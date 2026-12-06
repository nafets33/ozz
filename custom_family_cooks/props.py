from master_cookbook.cookbook_db import image_file_to_data_url


def _strings(value):
    if not isinstance(value, list):
        return []
    return [item for item in value if isinstance(item, str)]


def meal_prop(meal, cookbook_ids):
    name = meal.name
    if not isinstance(name, str) or not name.strip():
        return None
    return {
        "meal_id": meal.meal_id,
        "name": name,
        "category": meal.category,
        "description": meal.description if isinstance(meal.description, str) else "",
        "ingredients": _strings(meal.ingredients),
        "prep_instructions": meal.prep_instructions if isinstance(meal.prep_instructions, str) else "",
        "prep_time_minutes": meal.prep_time_minutes,
        "servings": meal.servings,
        "calories": meal.calories,
        "rating": meal.rating if type(meal.rating) is int else None,
        "other_tags": _strings(meal.other_tags),
        "primary_tags": _strings(meal.primary_tags),
        "image_src": image_file_to_data_url(meal.image_filename),
        "cookbook_ids": list(cookbook_ids or []),
    }


def cookbook_prop(cookbook, meals_by_id):
    meal_ids = cookbook.meal_ids if isinstance(cookbook.meal_ids, list) else []
    cover_src = None
    for meal_id in meal_ids:
        meal = meals_by_id.get(meal_id)
        if meal is None:
            continue
        src = image_file_to_data_url(meal.image_filename)
        if src is not None:
            cover_src = src
            break
    tags = cookbook.tags if isinstance(cookbook.tags, list) else []
    return {
        "cookbook_id": cookbook.cookbook_id,
        "name": cookbook.name,
        "description": cookbook.description if isinstance(cookbook.description, str) else "",
        "tags": list(tags),
        "meal_ids": list(meal_ids),
        "created_date": cookbook.created_date,
        "cover_src": cover_src,
    }


def build_props(meal_db, cookbook_db, draft, notice, is_admin):
    cookbooks = cookbook_db.get_all_cookbooks()
    ids_by_meal = {}
    for cookbook in cookbooks:
        meal_ids = cookbook.meal_ids if isinstance(cookbook.meal_ids, list) else []
        for meal_id in meal_ids:
            ids_by_meal.setdefault(meal_id, []).append(cookbook.cookbook_id)
    meals_by_id = {}
    meals = []
    for meal in meal_db.get_all_meals():
        meals_by_id[meal.meal_id] = meal
        prop = meal_prop(meal, ids_by_meal.get(meal.meal_id, []))
        if prop is not None:
            meals.append(prop)
    return {
        "meals": meals,
        "cookbooks": [cookbook_prop(cookbook, meals_by_id) for cookbook in cookbooks],
        "draft": draft,
        "viewer": {"is_admin": bool(is_admin)},
        "notice": notice,
    }
