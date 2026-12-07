import base64
from urllib.parse import urlparse

import requests
import streamlit as st

from custom_family_cooks import family_cooks
from custom_family_cooks.props import build_props
from master_cookbook.cookbook_db import Cookbook, Meal, delete_meal_image, save_image_bytes
from master_cookbook.cookbook_scraper import pick_primary_tags, scrape_recipe_from_url
from master_cookbook.cookbook_utils import parse_recipe_text

_CATEGORIES = ("breakfast", "lunch", "dinner", "snack", "dessert")
_MIME_EXT = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/gif": "gif",
    "image/webp": "webp",
}
_IMAGE_EXTS = {"jpg", "jpeg", "png", "gif", "webp"}
_MAX_IMAGE = 1572864


def apply_host_chrome():
    st.markdown(
        """
        <style>
        .stApp { background: #f6f1e8; }
        [data-testid="stSidebar"] { background: #f6f1e8; }
        .block-container { max-width: 100%; padding-top: 1rem; padding-bottom: 0.25rem; }
        </style>
        """,
        unsafe_allow_html=True,
    )


def _notice(event_id, tone, text):
    return {"id": event_id, "tone": tone, "text": text}


def _pos_int(value):
    if isinstance(value, bool) or value is None:
        return None
    if isinstance(value, str):
        value = value.strip()
        if not value:
            return None
        try:
            value = float(value)
        except ValueError:
            return None
    if isinstance(value, (int, float)) and not isinstance(value, bool) and value > 0:
        return int(value)
    return None


def _tag_key(tag):
    return " ".join(tag.lower().replace("-", " ").split())


def _dedupe_tags(tags):
    out = []
    seen = set()
    for tag in tags:
        key = _tag_key(tag)
        if key in seen:
            continue
        seen.add(key)
        out.append(tag)
    return out


def _string_list(value, split_on):
    if isinstance(value, str):
        raw = value.split(split_on)
    elif isinstance(value, list):
        raw = value
    else:
        raw = []
    out = []
    for item in raw:
        if isinstance(item, str):
            text = item.strip()
            if text:
                out.append(text)
    return out


def _prep_instructions(value):
    if isinstance(value, list):
        return "\n".join(item for item in value if isinstance(item, str))
    if isinstance(value, str):
        return value
    return ""


def _decode_data_url(value):
    header, encoded = value.split(",", 1)
    mime = header
    if mime.startswith("data:"):
        mime = mime[5:]
    if mime.endswith(";base64"):
        mime = mime[: -len(";base64")]
    return mime, base64.b64decode(encoded)


def _drop_previous_image(existing, new_name):
    previous = existing.image_filename if existing else None
    if previous and previous != new_name:
        delete_meal_image(previous)


def _image_for_save(payload, meal_name, category, existing, is_update):
    """Return (include_filename, filename, notice_text or None)."""
    include = not is_update
    filename = None
    notice = None

    def keep_previous():
        nonlocal include, filename
        if is_update:
            include = False
            filename = None
        else:
            include = True
            filename = None

    image_base64 = payload.get("image_base64")
    image_url = payload.get("image_url")
    if image_base64:
        try:
            mime, data = _decode_data_url(image_base64)
            ext = _MIME_EXT.get(mime)
            if not ext:
                notice = "Meal saved. Use a PNG, JPEG, GIF, or WebP photo."
                keep_previous()
            elif len(data) > _MAX_IMAGE:
                notice = "Meal saved. The photo is too large to show."
                keep_previous()
            else:
                new_name = save_image_bytes(data, "upload." + ext, meal_name, category)
                if is_update:
                    _drop_previous_image(existing, new_name)
                include = True
                filename = new_name
        except Exception:
            keep_previous()
    elif image_url:
        saved = False
        try:
            if isinstance(image_url, str) and (
                image_url.startswith("http://") or image_url.startswith("https://")
            ):
                response = requests.get(image_url, timeout=10)
                content_type = response.headers.get("Content-Type") or ""
                if response.status_code == 200 and (
                    content_type == "" or content_type.startswith("image/")
                ):
                    data = response.content
                    if len(data) <= _MAX_IMAGE:
                        ext = os_path_ext(image_url)
                        new_name = save_image_bytes(data, "remote." + ext, meal_name, category)
                        if is_update:
                            _drop_previous_image(existing, new_name)
                        include = True
                        filename = new_name
                        saved = True
        except Exception:
            saved = False
        if not saved:
            notice = "Meal saved. The photo could not be downloaded."
            keep_previous()
    elif payload.get("clear_image") is True and is_update:
        if existing and existing.image_filename:
            delete_meal_image(existing.image_filename)
        include = True
        filename = None
    else:
        keep_previous()
    return include, filename, notice


def os_path_ext(image_url):
    ext = urlparse(image_url).path.rsplit(".", 1)[-1].lower() if "." in urlparse(image_url).path else ""
    if ext not in _IMAGE_EXTS:
        return "jpg"
    return ext


def _norm_text(value):
    if not isinstance(value, str):
        return ""
    return " ".join(value.lower().split())


def _same_recipe(meal_db, name, category, ingredients):
    """A create of the same name, category, and ingredients is the same meal."""
    want_name = _norm_text(name)
    want_ings = tuple(_norm_text(item) for item in ingredients)
    for meal in meal_db.get_all_meals():
        if meal.category != category or _norm_text(meal.name) != want_name:
            continue
        have = meal.ingredients if isinstance(meal.ingredients, list) else []
        if tuple(_norm_text(item) for item in have) == want_ings:
            return meal
    return None


def _sync_membership(cookbook_db, meal_id, cookbook_ids):
    current = cookbook_db.get_cookbooks_for_meal(meal_id)
    current_ids = [cookbook.cookbook_id for cookbook in current]
    for cookbook_id in cookbook_ids:
        if cookbook_id not in current_ids:
            cookbook_db.add_meal_to_cookbook(cookbook_id, meal_id)
    for cookbook_id in current_ids:
        if cookbook_id not in cookbook_ids:
            cookbook_db.remove_meal_from_cookbook(cookbook_id, meal_id)


def _add_membership(cookbook_db, meal_id, cookbook_ids):
    for cookbook_id in cookbook_ids:
        cookbook_db.add_meal_to_cookbook(cookbook_id, meal_id)


def _save_meal(event, meal_db, cookbook_db):
    event_id = event["id"]
    payload = event.get("payload") or {}
    name = payload.get("name")
    if not isinstance(name, str) or not name.strip():
        st.session_state["fc_notice"] = _notice(
            event_id, "err", "Name and at least one ingredient are required."
        )
        return
    name = name.strip()
    ingredients = _string_list(payload.get("ingredients"), "\n")
    if not ingredients:
        st.session_state["fc_notice"] = _notice(
            event_id, "err", "Name and at least one ingredient are required."
        )
        return
    category = payload.get("category")
    if not isinstance(category, str) or category.lower() not in _CATEGORIES:
        st.session_state["fc_notice"] = _notice(
            event_id, "err", "Category must be breakfast, lunch, dinner, snack, or dessert."
        )
        return
    category = category.lower()
    description = payload.get("description")
    if not isinstance(description, str):
        description = ""
    prep_instructions = _prep_instructions(payload.get("prep_instructions"))
    prep_time_minutes = _pos_int(payload.get("prep_time_minutes"))
    servings = _pos_int(payload.get("servings"))
    calories = _pos_int(payload.get("calories"))
    rating = payload.get("rating", None)
    if type(rating) is int and 1 <= rating <= 5:
        rating_value = rating
    else:
        rating_value = None
    primary_tags = _dedupe_tags(_string_list(payload.get("primary_tags"), ","))
    other_tags = _dedupe_tags(_string_list(payload.get("other_tags"), ","))
    primary_keys = {_tag_key(tag) for tag in primary_tags}
    other_tags = [tag for tag in other_tags if _tag_key(tag) not in primary_keys]
    source_domain = payload.get("source_domain")
    if isinstance(source_domain, str) and source_domain.strip():
        tag = "from-" + source_domain.strip()
        primary_tags = [item for item in primary_tags if _tag_key(item) != _tag_key(tag)]
        if tag not in other_tags:
            other_tags.append(tag)
    raw_ids = payload.get("cookbook_ids")
    if not isinstance(raw_ids, list):
        raw_ids = []
    cookbook_ids = []
    for item in raw_ids:
        if isinstance(item, str) and item not in cookbook_ids:
            cookbook_ids.append(item)
    meal_id = payload.get("meal_id")
    is_update = bool(meal_id)
    adopted = False
    existing = None
    if is_update:
        existing = meal_db.get_meal(meal_id)
        if existing is None:
            st.session_state["fc_notice"] = _notice(
                event_id, "err", "That meal is not in the library."
            )
            return
    else:
        existing = _same_recipe(meal_db, name, category, ingredients)
        if existing is not None:
            meal_id = existing.meal_id
            is_update = True
            adopted = True
    include_image, image_filename, image_notice = _image_for_save(
        payload, name, category, existing, is_update
    )
    fields = dict(
        name=name,
        category=category,
        ingredients=ingredients,
        description=description,
        prep_instructions=prep_instructions,
        primary_tags=primary_tags,
        other_tags=other_tags,
        prep_time_minutes=prep_time_minutes,
        servings=servings,
        calories=calories,
        rating=rating_value,
    )
    if include_image:
        fields["image_filename"] = image_filename
    if is_update:
        meal_db.update_meal(meal_id, **fields)
    else:
        try:
            meal = Meal(
                name=name,
                category=category,
                ingredients=ingredients,
                description=description,
                prep_instructions=prep_instructions,
                image_filename=image_filename if include_image else None,
                primary_tags=primary_tags,
                other_tags=other_tags,
                prep_time_minutes=prep_time_minutes,
                servings=servings,
                calories=calories,
                rating=rating_value,
            )
        except ValueError as exc:
            if str(exc).startswith("Category must"):
                st.session_state["fc_notice"] = _notice(
                    event_id,
                    "err",
                    "Category must be breakfast, lunch, dinner, snack, or dessert.",
                )
                return
            raise
        meal_id = meal_db.add_meal(meal)
    if adopted:
        _add_membership(cookbook_db, meal_id, cookbook_ids)
    else:
        _sync_membership(cookbook_db, meal_id, cookbook_ids)
    st.session_state["fc_draft"] = None
    if image_notice:
        st.session_state["fc_notice"] = _notice(event_id, "err", image_notice)
    else:
        st.session_state["fc_notice"] = _notice(event_id, "ok", "Saved.")


def _delete_meal(event, meal_db, cookbook_db):
    event_id = event["id"]
    payload = event.get("payload") or {}
    meal_id = payload.get("meal_id")
    meal = meal_db.get_meal(meal_id) if meal_id else None
    if meal is None:
        st.session_state["fc_notice"] = _notice(
            event_id, "err", "That meal is not in the library."
        )
        return
    if meal.image_filename:
        delete_meal_image(meal.image_filename)
    meal_db.delete_meal(meal_id)
    for cookbook in cookbook_db.get_cookbooks_for_meal(meal_id):
        cookbook_db.remove_meal_from_cookbook(cookbook.cookbook_id, meal_id)
    draft = st.session_state.get("fc_draft")
    if isinstance(draft, dict) and draft.get("meal_id") == meal_id:
        st.session_state["fc_draft"] = None
    st.session_state["fc_notice"] = _notice(event_id, "ok", "Deleted.")


def _save_cookbook(event, cookbook_db):
    event_id = event["id"]
    payload = event.get("payload") or {}
    name = payload.get("name")
    if not isinstance(name, str) or not name.strip():
        st.session_state["fc_notice"] = _notice(event_id, "err", "Name is required.")
        return
    name = name.strip()
    description = payload.get("description")
    if not isinstance(description, str):
        description = ""
    tags = _string_list(payload.get("tags"), ",")
    cookbook_id = payload.get("cookbook_id")
    if cookbook_id:
        ok = cookbook_db.update_cookbook(
            cookbook_id, name=name, description=description, tags=tags
        )
    else:
        ok = cookbook_db.add_cookbook(Cookbook(name, description, tags=tags))
    if not ok:
        st.session_state["fc_notice"] = _notice(
            event_id, "err", "Could not save that cookbook."
        )
        return
    st.session_state["fc_notice"] = _notice(event_id, "ok", "Saved.")


def _delete_cookbook(event, cookbook_db):
    event_id = event["id"]
    if st.session_state.get("admin") is not True:
        st.session_state["fc_notice"] = _notice(
            event_id, "err", "Only an admin can delete a cookbook."
        )
        return
    payload = event.get("payload") or {}
    cookbook_id = payload.get("cookbook_id")
    ok = cookbook_db.delete_cookbook(cookbook_id) if cookbook_id else False
    if not ok:
        st.session_state["fc_notice"] = _notice(
            event_id, "err", "Could not delete that cookbook."
        )
        return
    st.session_state["fc_notice"] = _notice(event_id, "ok", "Deleted.")


def _id_list(value):
    if not isinstance(value, list):
        return []
    out = []
    for item in value:
        if isinstance(item, str) and item not in out:
            out.append(item)
    return out


def _set_cookbook_meals(event, cookbook_db):
    event_id = event["id"]
    payload = event.get("payload") or {}
    cookbook_id = payload.get("cookbook_id")
    if not cookbook_id or cookbook_db.get_cookbook(cookbook_id) is None:
        st.session_state["fc_notice"] = _notice(
            event_id, "err", "That cookbook is not in the library."
        )
        return
    for meal_id in _id_list(payload.get("add_ids")):
        cookbook_db.add_meal_to_cookbook(cookbook_id, meal_id)
    for meal_id in _id_list(payload.get("remove_ids")):
        cookbook_db.remove_meal_from_cookbook(cookbook_id, meal_id)
    st.session_state["fc_notice"] = _notice(event_id, "ok", "Saved.")


def _coerce_draft_meal(data):
    if not isinstance(data, dict):
        data = {}
    name = data.get("name")
    if not isinstance(name, str):
        name = ""
    description = data.get("description")
    if not isinstance(description, str):
        description = ""
    category = data.get("category")
    if isinstance(category, str):
        category = category.lower()
    else:
        category = ""
    if category not in _CATEGORIES:
        category = "lunch"
    return {
        "meal_id": None,
        "name": name,
        "category": category,
        "description": description,
        "ingredients": _string_list(data.get("ingredients"), "\n"),
        "prep_instructions": _prep_instructions(data.get("prep_instructions")),
        "prep_time_minutes": data.get("prep_time_minutes"),
        "servings": data.get("servings"),
        "calories": data.get("calories"),
        "rating": None,
        "primary_tags": _string_list(data.get("primary_tags"), ","),
        "other_tags": _string_list(data.get("other_tags"), ","),
        "image_src": None,
        "cookbook_ids": [],
    }


def _import_url(event):
    event_id = event["id"]
    payload = event.get("payload") or {}
    url = payload.get("url")
    if not isinstance(url, str) or not url.strip():
        st.session_state["fc_notice"] = _notice(event_id, "err", "Paste a URL first.")
        return
    url = url.strip()
    scraped = scrape_recipe_from_url(url)
    if not isinstance(scraped, dict):
        st.session_state["fc_notice"] = _notice(event_id, "err", "Could not read that URL.")
        return
    draft = _coerce_draft_meal(scraped)
    primary = pick_primary_tags(scraped, draft["category"])
    primary_keys = {_tag_key(tag) for tag in primary}
    draft["primary_tags"] = primary
    draft["other_tags"] = _dedupe_tags(
        [tag for tag in draft["other_tags"] if _tag_key(tag) not in primary_keys]
    )
    source_domain = scraped.get("source_domain")
    if not isinstance(source_domain, str):
        source_domain = ""
    source_domain = source_domain.strip()
    source_url = scraped.get("source_url")
    if not isinstance(source_url, str) or not source_url.strip():
        source_url = url
    else:
        source_url = source_url.strip()
    if source_domain:
        tag = "from-" + source_domain
        if tag not in draft["other_tags"]:
            draft["other_tags"].append(tag)
    draft["source"] = "url"
    draft["source_label"] = source_domain or url
    draft["source_domain"] = source_domain
    draft["source_url"] = source_url
    image_url = scraped.get("image_url")
    if isinstance(image_url, str) and image_url.strip():
        draft["image_url"] = image_url.strip()
    st.session_state["fc_draft"] = draft
    st.session_state["fc_notice"] = None


def _extract_image(event):
    event_id = event["id"]
    payload = event.get("payload") or {}
    image_base64 = payload.get("image_base64")
    if not isinstance(image_base64, str) or "," not in image_base64:
        st.session_state["fc_notice"] = _notice(event_id, "err", "Could not read that photo.")
        return
    try:
        _mime, data = _decode_data_url(image_base64)
    except Exception:
        st.session_state["fc_notice"] = _notice(event_id, "err", "Could not read that photo.")
        return
    if not data:
        st.session_state["fc_notice"] = _notice(event_id, "err", "Could not read that photo.")
        return
    try:
        import io

        from PIL import Image
        import pytesseract

        image = Image.open(io.BytesIO(data))
        text = pytesseract.image_to_string(image)
    except Exception:
        st.session_state["fc_notice"] = _notice(
            event_id,
            "err",
            "Could not read that photo. Tesseract has to be installed for photo import.",
        )
        return
    if not isinstance(text, str) or not text.strip():
        st.session_state["fc_notice"] = _notice(event_id, "err", "No text found in that photo.")
        return
    parsed = parse_recipe_text(text)
    draft = _coerce_draft_meal(parsed if isinstance(parsed, dict) else {})
    filename = payload.get("filename")
    if not isinstance(filename, str):
        filename = ""
    raw_text = parsed.get("raw_text") if isinstance(parsed, dict) else None
    if not isinstance(raw_text, str):
        raw_text = text
    draft["source"] = "image"
    draft["source_label"] = filename
    draft["raw_text"] = raw_text
    st.session_state["fc_draft"] = draft


def _dismiss_draft():
    st.session_state["fc_draft"] = None


def handle_event(event, meal_db, cookbook_db):
    if not event or not event.get("id"):
        return
    if event["id"] == st.session_state.get("fc_event_id"):
        return
    st.session_state["fc_event_id"] = event["id"]
    try:
        event_type = event.get("type")
        if event_type == "save_meal":
            _save_meal(event, meal_db, cookbook_db)
        elif event_type == "delete_meal":
            _delete_meal(event, meal_db, cookbook_db)
        elif event_type == "save_cookbook":
            _save_cookbook(event, cookbook_db)
        elif event_type == "delete_cookbook":
            _delete_cookbook(event, cookbook_db)
        elif event_type == "set_cookbook_meals":
            _set_cookbook_meals(event, cookbook_db)
        elif event_type == "import_url":
            _import_url(event)
        elif event_type == "extract_image":
            _extract_image(event)
        elif event_type == "dismiss_draft":
            _dismiss_draft()
        else:
            st.session_state["fc_notice"] = _notice(event["id"], "err", "Unsupported event.")
    except Exception:
        st.session_state["fc_notice"] = _notice(event["id"], "err", "Something went wrong.")
    st.rerun()


def render_family_cooks(meal_db, cookbook_db):
    apply_host_chrome()
    props = build_props(
        meal_db,
        cookbook_db,
        st.session_state.get("fc_draft"),
        st.session_state.get("fc_notice"),
        bool(st.session_state.get("admin", False)),
    )
    event = family_cooks(
        meals=props["meals"],
        cookbooks=props["cookbooks"],
        draft=props["draft"],
        viewer=props["viewer"],
        notice=props["notice"],
    )
    handle_event(event, meal_db, cookbook_db)
