import { useEffect, useMemo, useRef, useState } from "react"
import { Streamlit } from "streamlit-component-lib"
import "./family_cooks.css"

const CATEGORIES = [
  ["all", "All"],
  ["breakfast", "Breakfast"],
  ["lunch", "Lunch"],
  ["dinner", "Dinner"],
  ["snack", "Snack"],
  ["dessert", "Dessert"],
]

function navFor(screen) {
  if (screen === "cookbooks" || screen === "cookbook") {
    return "cookbooks"
  }
  if (screen === "add") {
    return "add"
  }
  return "browse"
}

function newestKey(mealId) {
  const m = /_(\d{14})$/.exec(mealId || "")
  return m ? m[1] : ""
}

function filterMeals(meals, { search, category, cookbookId, tags, sort }) {
  let out = meals.slice()
  if (cookbookId) {
    out = out.filter((meal) => (meal.cookbook_ids || []).includes(cookbookId))
  }
  if (category !== "all") {
    out = out.filter((meal) => meal.category === category)
  }
  const query = (search || "").trim().toLowerCase()
  if (query) {
    out = out.filter((meal) => {
      if ((meal.name || "").toLowerCase().includes(query)) {
        return true
      }
      const haystack = (meal.ingredients || []).concat(meal.primary_tags || [], meal.other_tags || [])
      return haystack.some((item) => String(item).toLowerCase().includes(query))
    })
  }
  if (tags && tags.length) {
    out = out.filter((meal) =>
      tags.some((tag) => (meal.primary_tags || []).includes(tag))
    )
  }
  if (sort === "name") {
    out.sort((a, b) => {
      const left = (a.name || "").toLowerCase()
      const right = (b.name || "").toLowerCase()
      if (left < right) {
        return -1
      }
      if (left > right) {
        return 1
      }
      return 0
    })
  } else {
    out.sort((a, b) => {
      const left = newestKey(a.meal_id)
      const right = newestKey(b.meal_id)
      if (!left && !right) {
        return 0
      }
      if (!left) {
        return 1
      }
      if (!right) {
        return -1
      }
      if (left < right) {
        return 1
      }
      if (left > right) {
        return -1
      }
      return 0
    })
  }
  return out
}

function libraryTags(meals) {
  const found = new Set()
  meals.forEach((meal) => {
    ;(meal.primary_tags || []).forEach((tag) => {
      if (typeof tag === "string" && tag) {
        found.add(tag)
      }
    })
  })
  return Array.from(found).sort((a, b) => {
    if (a < b) {
      return -1
    }
    if (a > b) {
      return 1
    }
    return 0
  })
}

function mealsInCookbook(meals, cookbookId) {
  if (!cookbookId) {
    return meals
  }
  return meals.filter((meal) => (meal.cookbook_ids || []).includes(cookbookId))
}

function categoriesIn(meals) {
  const found = new Set(meals.map((meal) => meal.category))
  return CATEGORIES.filter(([value]) => value === "all" || found.has(value))
}

function positiveNumber(value) {
  return typeof value === "number" && value > 0
}

function metaLine(meal) {
  const parts = []
  if (meal.category) {
    const text = String(meal.category)
    parts.push(text.charAt(0).toUpperCase() + text.slice(1))
  }
  if (positiveNumber(meal.prep_time_minutes)) {
    parts.push(`${meal.prep_time_minutes} min`)
  }
  if (meal.servings != null) {
    parts.push(`${meal.servings} servings`)
  }
  return parts.join(" · ")
}

function starCount(rating) {
  if (typeof rating !== "number" || !Number.isInteger(rating)) {
    return 0
  }
  if (rating < 1 || rating > 5) {
    return 0
  }
  return rating
}

function stepLines(value) {
  return String(value || "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
}

function Stars({ rating }) {
  const filled = starCount(rating)
  return (
    <div className="fc-stars" aria-hidden="true">
      {[1, 2, 3, 4, 5].map((index) => (
        <span key={index} className={index <= filled ? "fc-star-on" : "fc-star-off"}>
          {index <= filled ? "★" : "☆"}
        </span>
      ))}
    </div>
  )
}

function MealCard({ meal, onOpen }) {
  return (
    <button type="button" className="fc-card" onClick={() => onOpen(meal.meal_id)}>
      <div className="fc-card-photo">
        {meal.image_src ? <img alt="" src={meal.image_src} /> : null}
      </div>
      <div className="fc-card-body">
        <div className="fc-card-name">{meal.name}</div>
        {positiveNumber(meal.prep_time_minutes) ? (
          <div className="fc-card-time">{meal.prep_time_minutes} min</div>
        ) : null}
      </div>
    </button>
  )
}

function recipeCount(cookbook, meals) {
  const ids = new Set(meals.map((meal) => meal.meal_id))
  return (cookbook.meal_ids || []).filter((id) => ids.has(id)).length
}

function mealsForCookbook(cookbook, meals) {
  const byId = new Map(meals.map((meal) => [meal.meal_id, meal]))
  const out = []
  ;(cookbook.meal_ids || []).forEach((id) => {
    const meal = byId.get(id)
    if (meal) {
      out.push(meal)
    }
  })
  return out
}

function cleanTags(tags) {
  return (tags || []).filter((tag) => typeof tag === "string" && tag.trim())
}

function splitTags(value) {
  return String(value || "")
    .split(",")
    .map((tag) => tag.trim())
    .filter(Boolean)
}

function CookbookFields({
  idPrefix,
  name,
  description,
  tags,
  onName,
  onDescription,
  onTags,
  onSave,
  onCancel,
}) {
  return (
    <div className="fc-inline-form">
      <label className="fc-form-label" htmlFor={idPrefix + "-name"}>
        Name
      </label>
      <input
        id={idPrefix + "-name"}
        className="fc-field"
        type="text"
        value={name}
        aria-label="Name"
        onChange={(event) => onName(event.target.value)}
      />
      <label className="fc-form-label" htmlFor={idPrefix + "-description"}>
        Description
      </label>
      <input
        id={idPrefix + "-description"}
        className="fc-field"
        type="text"
        value={description}
        aria-label="Description"
        onChange={(event) => onDescription(event.target.value)}
      />
      <label className="fc-form-label" htmlFor={idPrefix + "-tags"}>
        Tags
      </label>
      <input
        id={idPrefix + "-tags"}
        className="fc-field"
        type="text"
        value={tags}
        aria-label="Tags"
        onChange={(event) => onTags(event.target.value)}
      />
      <button type="button" className="fc-btn-accent fc-save" onClick={onSave}>
        Save
      </button>
      <button type="button" className="fc-btn-text" onClick={onCancel}>
        Cancel
      </button>
    </div>
  )
}

function CookbookCard({ cookbook, count, onOpen }) {
  return (
    <button type="button" className="fc-card" onClick={() => onOpen(cookbook.cookbook_id)}>
      <div className="fc-card-photo">
        {cookbook.cover_src ? <img alt="" src={cookbook.cover_src} /> : null}
      </div>
      <div className="fc-card-body">
        <div className="fc-cookbook-card-name">{cookbook.name}</div>
        <div className="fc-card-count">{count} recipes</div>
        {cookbook.description ? (
          <div className="fc-clamp-2 fc-card-desc">{cookbook.description}</div>
        ) : null}
      </div>
    </button>
  )
}

export default function FamilyCooks({
  meals,
  cookbooks,
  draft,
  viewer,
  notice,
  onScreen,
}) {
  const mealList = useMemo(() => (Array.isArray(meals) ? meals : []), [meals])
  const cookbookList = Array.isArray(cookbooks) ? cookbooks : []
  const [screen, setScreen] = useState("browse")
  const [recipeFrom, setRecipeFrom] = useState("browse")
  const [selectedMealId, setSelectedMealId] = useState(null)
  const [selectedCookbookId, setSelectedCookbookId] = useState(null)
  const [category, setCategory] = useState("all")
  const [cookbookId, setCookbookId] = useState("")
  const [tags, setTags] = useState([])
  const [sort, setSort] = useState("newest")
  const [search, setSearch] = useState("")
  const [checked, setChecked] = useState({})
  const [source, setSource] = useState("write")
  const [editingMealId, setEditingMealId] = useState(null)
  const [formName, setFormName] = useState("")
  const [formDescription, setFormDescription] = useState("")
  const [ingredientLines, setIngredientLines] = useState([""])
  const [stepRows, setStepRows] = useState([""])
  const [formCookbookIds, setFormCookbookIds] = useState([])
  const [moreOpen, setMoreOpen] = useState(false)
  const [formCategory, setFormCategory] = useState("lunch")
  const [prepTime, setPrepTime] = useState("")
  const [servingsInput, setServingsInput] = useState("")
  const [caloriesInput, setCaloriesInput] = useState("")
  const [tagsInput, setTagsInput] = useState("")
  const [primaryTags, setPrimaryTags] = useState([])
  const [primaryInput, setPrimaryInput] = useState("")
  const [formRating, setFormRating] = useState(null)
  const [photoDataUrl, setPhotoDataUrl] = useState(null)
  const [photoRemoved, setPhotoRemoved] = useState(false)
  const [existingImageSrc, setExistingImageSrc] = useState(null)
  const [photoError, setPhotoError] = useState("")
  const [linkUrl, setLinkUrl] = useState("")
  const [cardFilename, setCardFilename] = useState("")
  const [draftImageUrl, setDraftImageUrl] = useState(null)
  const [draftSourceDomain, setDraftSourceDomain] = useState("")
  const [rawText, setRawText] = useState("")
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [creatingCookbook, setCreatingCookbook] = useState(false)
  const [cbName, setCbName] = useState("")
  const [cbDescription, setCbDescription] = useState("")
  const [cbTags, setCbTags] = useState("")
  const [editingCookbook, setEditingCookbook] = useState(false)
  const [editName, setEditName] = useState("")
  const [editDescription, setEditDescription] = useState("")
  const [editTags, setEditTags] = useState("")
  const [confirmDeleteCookbook, setConfirmDeleteCookbook] = useState(false)
  const [recipesOpen, setRecipesOpen] = useState(false)
  const [recipeSearch, setRecipeSearch] = useState("")
  const [recipeChecks, setRecipeChecks] = useState({})
  const lastNoticeId = useRef(null)
  const pendingEvent = useRef(null)
  const savingRef = useRef(false)
  const [saving, setSaving] = useState(false)
  const lastDraftKey = useRef(undefined)
  const cardPhotoRef = useRef(null)

  useEffect(() => {
    if (onScreen) {
      onScreen(screen)
    }
  }, [screen, onScreen])

  useEffect(() => {
    setConfirmDelete(false)
  }, [selectedMealId])

  const isAdmin = !!(viewer && viewer.is_admin)

  function go(next) {
    setScreen(next)
  }

  function resetWriteForm() {
    setEditingMealId(null)
    setFormName("")
    setFormDescription("")
    setIngredientLines([""])
    setStepRows([""])
    setFormCookbookIds([])
    setMoreOpen(false)
    setFormCategory("lunch")
    setPrepTime("")
    setServingsInput("")
    setCaloriesInput("")
    setTagsInput("")
    setPrimaryTags([])
    setPrimaryInput("")
    setFormRating(null)
    setPhotoDataUrl(null)
    setPhotoRemoved(false)
    setExistingImageSrc(null)
    setPhotoError("")
    setDraftImageUrl(null)
    setDraftSourceDomain("")
    setRawText("")
    setLinkUrl("")
    setCardFilename("")
    cardPhotoRef.current = null
    setSource("write")
  }

  function fillForm(meal, mealId) {
    const lines = (meal.ingredients || []).filter((line) => String(line).trim())
    const steps = stepLines(meal.prep_instructions)
    const categoryValue = CATEGORIES.some(([value]) => value === meal.category && value !== "all")
      ? meal.category
      : "lunch"
    setEditingMealId(mealId || null)
    setFormName(meal.name || "")
    setFormDescription(typeof meal.description === "string" ? meal.description : "")
    setIngredientLines(lines.length ? lines : [""])
    setStepRows(steps.length ? steps : [""])
    setFormCookbookIds(Array.isArray(meal.cookbook_ids) ? meal.cookbook_ids.slice() : [])
    setMoreOpen(false)
    setFormCategory(categoryValue)
    setPrepTime(positiveNumber(meal.prep_time_minutes) ? String(meal.prep_time_minutes) : "")
    setServingsInput(positiveNumber(meal.servings) ? String(meal.servings) : "")
    setCaloriesInput(positiveNumber(meal.calories) ? String(meal.calories) : "")
    setPrimaryTags(cleanTags(meal.primary_tags))
    setPrimaryInput("")
    setTagsInput(cleanTags(meal.other_tags).join(", "))
    const stars = starCount(meal.rating)
    setFormRating(stars || null)
    setPhotoDataUrl(null)
    setPhotoRemoved(false)
    setExistingImageSrc(meal.image_src || null)
    setPhotoError("")
    setDraftImageUrl(null)
    setDraftSourceDomain("")
    setRawText("")
  }

  function openBlankAdd() {
    resetWriteForm()
    setScreen("add")
  }

  function beginEdit(meal) {
    fillForm(meal, meal.meal_id)
    setSource("write")
    setScreen("add")
  }

  function sendEvent(type, payload) {
    pendingEvent.current = { type, payload }
    Streamlit.setComponentValue({
      id: crypto.randomUUID(),
      type,
      payload,
    })
  }

  useEffect(() => {
    if (!notice || !notice.id || notice.id === lastNoticeId.current) {
      return
    }
    lastNoticeId.current = notice.id
    savingRef.current = false
    setSaving(false)
    const pending = pendingEvent.current
    if (!pending) {
      return
    }
    const text = notice.text || ""
    const saved = text === "Saved." || text.indexOf("Meal saved.") === 0
    if (pending.type === "save_meal" && saved) {
      if (pending.payload && pending.payload.meal_id) {
        setSelectedMealId(pending.payload.meal_id)
        setScreen("recipe")
      } else {
        resetWriteForm()
        setScreen("add")
      }
    } else if (pending.type === "delete_meal" && text === "Deleted.") {
      setSelectedMealId(null)
      setScreen("browse")
    } else if (pending.type === "save_cookbook" && text === "Saved.") {
      if (pending.payload && pending.payload.cookbook_id) {
        setEditingCookbook(false)
        setScreen("cookbook")
      } else {
        setCreatingCookbook(false)
        setCbName("")
        setCbDescription("")
        setCbTags("")
        setScreen("cookbooks")
      }
    } else if (pending.type === "delete_cookbook" && text === "Deleted.") {
      setSelectedCookbookId(null)
      setConfirmDeleteCookbook(false)
      setEditingCookbook(false)
      setRecipesOpen(false)
      setScreen("cookbooks")
    }
  }, [notice])

  useEffect(() => {
    const key = draft ? JSON.stringify(draft) : null
    if (key === lastDraftKey.current) {
      return
    }
    lastDraftKey.current = key
    if (!draft || typeof draft !== "object") {
      return
    }
    fillForm(draft, null)
    if (draft.source === "url") {
      setSource("link")
      const remote =
        !draft.image_src && typeof draft.image_url === "string" && draft.image_url.trim()
          ? draft.image_url.trim()
          : null
      setDraftImageUrl(remote)
      setDraftSourceDomain(
        typeof draft.source_domain === "string" ? draft.source_domain.trim() : ""
      )
      setRawText("")
    } else if (draft.source === "image") {
      setSource("photo")
      setDraftImageUrl(null)
      setDraftSourceDomain("")
      setRawText(typeof draft.raw_text === "string" ? draft.raw_text : "")
      if (cardPhotoRef.current) {
        setPhotoDataUrl(cardPhotoRef.current)
        setPhotoRemoved(false)
      }
    } else {
      setSource("write")
      setDraftImageUrl(null)
      setDraftSourceDomain("")
      setRawText(typeof draft.raw_text === "string" ? draft.raw_text : "")
    }
    setScreen("add")
  }, [draft])

  function openMeal(mealId) {
    setSelectedMealId(mealId)
    setRecipeFrom("browse")
    setScreen("recipe")
  }

  function openCookbook(id) {
    setSelectedCookbookId(id)
    setEditingCookbook(false)
    setConfirmDeleteCookbook(false)
    setRecipesOpen(false)
    setScreen("cookbook")
  }

  function openNewCookbook() {
    if (!creatingCookbook) {
      setCbName("")
      setCbDescription("")
      setCbTags("")
    }
    setCreatingCookbook(true)
  }

  function cancelNewCookbook() {
    setCreatingCookbook(false)
    setCbName("")
    setCbDescription("")
    setCbTags("")
  }

  function saveNewCookbook() {
    sendEvent("save_cookbook", {
      name: cbName.trim(),
      description: cbDescription,
      tags: splitTags(cbTags),
    })
  }

  function openCookbookEdit() {
    if (!selectedCookbook) {
      return
    }
    setEditName(selectedCookbook.name || "")
    setEditDescription(
      typeof selectedCookbook.description === "string" ? selectedCookbook.description : ""
    )
    setEditTags(
      (selectedCookbook.tags || []).filter((tag) => typeof tag === "string").join(", ")
    )
    setEditingCookbook(true)
    setConfirmDeleteCookbook(false)
  }

  function saveCookbookEdit() {
    if (!selectedCookbook) {
      return
    }
    sendEvent("save_cookbook", {
      name: editName.trim(),
      description: editDescription,
      tags: splitTags(editTags),
      cookbook_id: selectedCookbook.cookbook_id,
    })
  }

  function toggleRecipes() {
    if (!selectedCookbook) {
      return
    }
    if (recipesOpen) {
      setRecipesOpen(false)
      return
    }
    const members = new Set(selectedCookbook.meal_ids || [])
    const checks = {}
    mealList.forEach((meal) => {
      checks[meal.meal_id] = members.has(meal.meal_id)
    })
    setRecipeChecks(checks)
    setRecipeSearch("")
    setRecipesOpen(true)
  }

  function applyRecipes() {
    if (!selectedCookbook) {
      return
    }
    const members = new Set(selectedCookbook.meal_ids || [])
    const shown = new Set(mealList.map((meal) => meal.meal_id))
    const addIds = []
    const removeIds = []
    shown.forEach((id) => {
      const checked = !!recipeChecks[id]
      if (checked && !members.has(id)) {
        addIds.push(id)
      }
      if (!checked && members.has(id)) {
        removeIds.push(id)
      }
    })
    sendEvent("set_cookbook_meals", {
      cookbook_id: selectedCookbook.cookbook_id,
      add_ids: addIds,
      remove_ids: removeIds,
    })
    setRecipesOpen(false)
  }

  function openCookbookMeal(mealId) {
    setSelectedMealId(mealId)
    setRecipeFrom("cookbook")
    setScreen("recipe")
  }

  function toggleTag(tag) {
    setTags((current) =>
      current.includes(tag) ? current.filter((item) => item !== tag) : current.concat(tag)
    )
  }

  function toggleIngredient(key) {
    setChecked((current) => ({ ...current, [key]: !current[key] }))
  }

  function optionalCount(text) {
    const trimmed = String(text ?? "").trim()
    if (!trimmed) {
      return null
    }
    const value = Number(trimmed)
    if (!Number.isFinite(value) || value <= 0) {
      return null
    }
    return Math.trunc(value)
  }

  function updateLine(setter, index, value) {
    setter((rows) => rows.map((row, rowIndex) => (rowIndex === index ? value : row)))
  }

  function removeLine(setter, index) {
    setter((rows) => {
      if (rows.length <= 1) {
        return [""]
      }
      return rows.filter((_, rowIndex) => rowIndex !== index)
    })
  }

  function onPhoto(event) {
    const file = event.target.files && event.target.files[0]
    event.target.value = ""
    if (!file) {
      return
    }
    if (file.size > 1572864) {
      setPhotoError("Use a photo under 1.5 MB.")
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setPhotoDataUrl(reader.result)
        setPhotoRemoved(false)
        setPhotoError("")
      }
    }
    reader.readAsDataURL(file)
  }

  function removePhoto() {
    setPhotoDataUrl(null)
    setPhotoError("")
    setPhotoRemoved(true)
    setExistingImageSrc(null)
    setDraftImageUrl(null)
  }

  function onCardPhoto(event) {
    const file = event.target.files && event.target.files[0]
    event.target.value = ""
    if (!file) {
      return
    }
    setCardFilename(file.name || "")
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === "string") {
        cardPhotoRef.current = reader.result
      }
    }
    reader.readAsDataURL(file)
  }

  function getRecipe() {
    sendEvent("import_url", { url: linkUrl.trim() })
  }

  function extractCard() {
    sendEvent("extract_image", {
      image_base64: cardPhotoRef.current || "",
      filename: cardFilename || "",
    })
  }

  function cancelDraft() {
    resetWriteForm()
    sendEvent("dismiss_draft", {})
  }

  function toggleCookbook(id) {
    setFormCookbookIds((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : current.concat(id)
    )
  }

  function clickStar(value) {
    setFormRating((current) => (current === value ? null : value))
  }

  function addPrimary(value) {
    const text = String(value || "").trim()
    if (!text) {
      return
    }
    setPrimaryTags((current) =>
      current.some((tag) => tag.toLowerCase() === text.toLowerCase()) ? current : current.concat(text)
    )
    setPrimaryInput("")
  }

  function saveMeal() {
    if (savingRef.current) {
      return
    }
    savingRef.current = true
    setSaving(true)
    const ingredients = ingredientLines.map((line) => line.trim()).filter(Boolean)
    const steps = stepRows.map((line) => line.trim()).filter(Boolean)
    const primaryKeys = new Set(primaryTags.map((tag) => tag.toLowerCase()))
    const tags = tagsInput
      .split(",")
      .map((tag) => tag.trim())
      .filter((tag) => tag && !primaryKeys.has(tag.toLowerCase()))
    const payload = {
      name: formName.trim(),
      category: formCategory,
      ingredients,
      description: formDescription,
      prep_instructions: steps.join("\n"),
      prep_time_minutes: optionalCount(prepTime),
      servings: optionalCount(servingsInput),
      calories: optionalCount(caloriesInput),
      primary_tags: primaryTags.slice(),
      other_tags: tags,
      cookbook_ids: formCookbookIds.slice(),
    }
    if (typeof formRating === "number") {
      payload.rating = formRating
    }
    if (editingMealId) {
      payload.meal_id = editingMealId
    }
    if (photoDataUrl) {
      payload.image_base64 = photoDataUrl
    } else if (photoRemoved && editingMealId) {
      payload.clear_image = true
    } else if (!photoRemoved && draftImageUrl) {
      payload.image_url = draftImageUrl
    }
    if (draftSourceDomain) {
      payload.source_domain = draftSourceDomain
    }
    sendEvent("save_meal", payload)
  }

  function sendDelete() {
    if (!selected || !selected.meal_id) {
      return
    }
    sendEvent("delete_meal", { meal_id: selected.meal_id })
  }

  const active = navFor(screen)
  const backLabel = recipeFrom === "cookbook" ? "← Cookbook" : "← Meals"
  const chipMeals = mealsInCookbook(mealList, cookbookId)
  const categoryChips = categoriesIn(chipMeals)
  const tagList = libraryTags(chipMeals)
  const shown = filterMeals(mealList, { search, category, cookbookId, tags, sort })

  useEffect(() => {
    const pool = mealsInCookbook(mealList, cookbookId)
    const allowed = new Set(libraryTags(pool))
    setTags((current) => {
      const next = current.filter((tag) => allowed.has(tag))
      if (next.length === current.length) {
        return current
      }
      return next
    })
    if (category !== "all" && !pool.some((meal) => meal.category === category)) {
      setCategory("all")
    }
  }, [mealList, cookbookId, category])
  const selected = mealList.find((meal) => meal.meal_id === selectedMealId) || null
  const photoPreview =
    photoDataUrl || (photoRemoved ? null : existingImageSrc || draftImageUrl)
  const serverDraft = !!(draft && typeof draft === "object")
  const selectedCookbook =
    cookbookList.find((cookbook) => cookbook.cookbook_id === selectedCookbookId) || null
  const cookbookMeals = selectedCookbook ? mealsForCookbook(selectedCookbook, mealList) : []

  function keepFieldVisible(event) {
    const el = event.target
    if (!el || !el.closest || !el.matches || !el.matches("input, textarea, select")) {
      return
    }
    window.setTimeout(() => {
      const scroller = el.closest(".fc-body, .fc-recipe-scroll")
      if (!scroller) {
        return
      }
      const field = el.getBoundingClientRect()
      const frame = scroller.getBoundingClientRect()
      if (field.bottom > frame.bottom - 24 || field.top < frame.top + 8) {
        el.scrollIntoView({ block: "center" })
      }
    }, 280)
  }

  return (
    <div className="fc-root" onFocus={keepFieldVisible}>
      <header className="fc-bar">
        <div className="fc-wordmark">Family Cooks</div>
        <nav className="fc-nav">
          <button
            type="button"
            className={active === "browse" ? "is-active" : ""}
            onClick={() => go("browse")}
          >
            Browse
          </button>
          <button
            type="button"
            className={active === "cookbooks" ? "is-active" : ""}
            onClick={() => go("cookbooks")}
          >
            Cookbooks
          </button>
          <button
            type="button"
            className={active === "add" ? "is-active" : ""}
            onClick={openBlankAdd}
          >
            Add
          </button>
        </nav>
        {screen === "browse" ? (
          <input
            className="fc-search"
            type="search"
            placeholder="Search meals or ingredients"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        ) : (
          <span className="fc-search-slot" />
        )}
      </header>
      {notice && notice.text ? (
        <div className={"fc-notice " + (notice.tone === "err" ? "is-err" : "is-ok")}>
          {notice.text}
        </div>
      ) : null}
      <div className="fc-body">
        {screen === "browse" ? (
          <div>
            {mealList.length ? (
            <div className="fc-filters">
              <div className="fc-chips">
                {categoryChips.map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    className={category === value ? "fc-chip is-filled" : "fc-chip"}
                    onClick={() => setCategory(value)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <label className="fc-cookbook">
                Cookbook
                <select
                  className="fc-select"
                  aria-label="Cookbook"
                  value={cookbookId}
                  onChange={(event) => setCookbookId(event.target.value)}
                >
                  <option value="">All</option>
                  {cookbookList.map((cookbook) => (
                    <option key={cookbook.cookbook_id} value={cookbook.cookbook_id}>
                      {cookbook.name}
                    </option>
                  ))}
                </select>
              </label>
              <div className="fc-sort">
                <button
                  type="button"
                  className={sort === "newest" ? "is-active" : ""}
                  onClick={() => setSort("newest")}
                >
                  Newest
                </button>
                <button
                  type="button"
                  className={sort === "name" ? "is-active" : ""}
                  onClick={() => setSort("name")}
                >
                  A–Z
                </button>
              </div>
              {tagList.length ? (
                <div className="fc-chips fc-tag-row">
                  {tagList.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      className={tags.includes(tag) ? "fc-chip is-filled" : "fc-chip"}
                      onClick={() => toggleTag(tag)}
                    >
                      {tag}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
            ) : null}
            {mealList.length === 0 ? (
              <div className="fc-empty-state">
                <p className="fc-empty">No meals yet.</p>
                <button type="button" className="fc-btn-accent" onClick={openBlankAdd}>
                  Add a meal
                </button>
              </div>
            ) : shown.length === 0 ? (
              <p className="fc-empty">No meals match.</p>
            ) : (
              <div className="fc-meal-grid">
                {shown.map((meal) => (
                  <MealCard key={meal.meal_id} meal={meal} onOpen={openMeal} />
                ))}
              </div>
            )}
          </div>
        ) : null}
        {screen === "recipe" ? (
          <div className="fc-recipe-page">
            <div className="fc-recipe-scroll">
            <button type="button" className="fc-btn-text fc-back" onClick={() => go(recipeFrom)}>
              {backLabel}
            </button>
            {selected ? (
              <div className="fc-recipe">
                <div className="fc-recipe-photo">
                  {selected.image_src ? (
                    <img alt="" src={selected.image_src} />
                  ) : (
                    <div className="fc-photo-empty" />
                  )}
                </div>
                <div>
                  <h1 className="fc-recipe-title">{selected.name}</h1>
                  {metaLine(selected) ? <p className="fc-meta">{metaLine(selected)}</p> : null}
                  {cleanTags(selected.primary_tags).length || cleanTags(selected.other_tags).length ? (
                    <div className="fc-recipe-tags">
                      {cleanTags(selected.primary_tags).map((tag) => (
                        <span key={"p-" + tag} className="fc-static-chip is-primary">
                          {tag}
                        </span>
                      ))}
                      {cleanTags(selected.other_tags).map((tag) => (
                        <span key={"s-" + tag} className="fc-static-chip">
                          {tag}
                        </span>
                      ))}
                    </div>
                  ) : null}
                  <Stars rating={selected.rating} />
                  <div className="fc-recipe-actions">
                    <button
                      type="button"
                      className="fc-btn-text fc-edit-inline"
                      onClick={() => beginEdit(selected)}
                    >
                      Edit
                    </button>
                    {confirmDelete ? (
                      <span className="fc-confirm">
                        Delete this meal?
                        <button type="button" className="fc-btn-text fc-btn-delete" onClick={sendDelete}>
                          Delete
                        </button>
                        <button
                          type="button"
                          className="fc-btn-text"
                          onClick={() => setConfirmDelete(false)}
                        >
                          Cancel
                        </button>
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="fc-btn-text fc-btn-delete"
                        onClick={() => setConfirmDelete(true)}
                      >
                        Delete
                      </button>
                    )}
                  </div>
                  {selected.description ? (
                    <p className="fc-description">{selected.description}</p>
                  ) : null}
                  <h2 className="fc-label">Ingredients</h2>
                  <ul className="fc-ingredients">
                    {(selected.ingredients || []).map((line, index) => {
                      const key = selected.meal_id + ":" + index
                      return (
                        <li key={key}>
                          <label>
                            <input
                              type="checkbox"
                              checked={!!checked[key]}
                              onChange={() => toggleIngredient(key)}
                            />
                            <span>{line}</span>
                          </label>
                        </li>
                      )
                    })}
                  </ul>
                  <h2 className="fc-label">Steps</h2>
                  <ol className="fc-steps">
                    {stepLines(selected.prep_instructions).map((line, index) => (
                      <li key={index}>{line}</li>
                    ))}
                  </ol>
                </div>
              </div>
            ) : (
              <h1 className="fc-recipe-title">Recipe</h1>
            )}
            </div>
            <div className="fc-edit-bar">
              <button
                type="button"
                className="fc-btn-text"
                onClick={() => selected && beginEdit(selected)}
              >
                Edit
              </button>
            </div>
          </div>
        ) : null}
        {screen === "cookbooks" ? (
          <div>
            {cookbookList.length === 0 ? (
              <p className="fc-empty">No cookbooks yet.</p>
            ) : (
              <div className="fc-screen-head">
                <button type="button" className="fc-btn-text" onClick={openNewCookbook}>
                  New cookbook
                </button>
              </div>
            )}
            {cookbookList.length === 0 ? (
              <button type="button" className="fc-btn-text" onClick={openNewCookbook}>
                New cookbook
              </button>
            ) : null}
            {creatingCookbook ? (
              <CookbookFields
                idPrefix="fc-new-cb"
                name={cbName}
                description={cbDescription}
                tags={cbTags}
                onName={setCbName}
                onDescription={setCbDescription}
                onTags={setCbTags}
                onSave={saveNewCookbook}
                onCancel={cancelNewCookbook}
              />
            ) : null}
            {cookbookList.length ? (
              <div className="fc-cookbook-grid">
                {cookbookList.map((cookbook) => (
                  <CookbookCard
                    key={cookbook.cookbook_id}
                    cookbook={cookbook}
                    count={recipeCount(cookbook, mealList)}
                    onOpen={openCookbook}
                  />
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
        {screen === "cookbook" ? (
          <div>
            <button type="button" className="fc-btn-text fc-back" onClick={() => go("cookbooks")}>
              ← Cookbooks
            </button>
            {selectedCookbook ? (
              <div>
                {editingCookbook ? (
                  <CookbookFields
                    idPrefix="fc-edit-cb"
                    name={editName}
                    description={editDescription}
                    tags={editTags}
                    onName={setEditName}
                    onDescription={setEditDescription}
                    onTags={setEditTags}
                    onSave={saveCookbookEdit}
                    onCancel={() => setEditingCookbook(false)}
                  />
                ) : (
                  <div>
                    <div className="fc-cookbook-title-row">
                      <h1 className="fc-cookbook-name">{selectedCookbook.name}</h1>
                      <button type="button" className="fc-btn-text" onClick={openCookbookEdit}>
                        Edit
                      </button>
                      <span className="fc-cookbook-count">
                        {recipeCount(selectedCookbook, mealList)} recipes
                      </span>
                    </div>
                    {selectedCookbook.description ? (
                      <p className="fc-description">{selectedCookbook.description}</p>
                    ) : null}
                    {(selectedCookbook.tags || []).length ? (
                      <div className="fc-cookbook-tags">
                        {selectedCookbook.tags.map((tag, index) => (
                          <span key={index} className="fc-static-chip">
                            {tag}
                          </span>
                        ))}
                      </div>
                    ) : null}
                  </div>
                )}
                {isAdmin ? (
                  confirmDeleteCookbook ? (
                    <div className="fc-confirm">
                      Delete this cookbook?
                      <button
                        type="button"
                        className="fc-btn-text fc-btn-delete"
                        onClick={() =>
                          sendEvent("delete_cookbook", {
                            cookbook_id: selectedCookbook.cookbook_id,
                          })
                        }
                      >
                        Delete
                      </button>
                      <button
                        type="button"
                        className="fc-btn-text"
                        onClick={() => setConfirmDeleteCookbook(false)}
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="fc-btn-text fc-btn-delete"
                      onClick={() => setConfirmDeleteCookbook(true)}
                    >
                      Delete cookbook
                    </button>
                  )
                ) : null}
                <div className="fc-add-recipes-row">
                  <button type="button" className="fc-btn-text" onClick={toggleRecipes}>
                    Add recipes
                  </button>
                </div>
                {recipesOpen ? (
                  <div className="fc-recipe-panel">
                    <input
                      className="fc-field"
                      type="search"
                      aria-label="Search meals"
                      value={recipeSearch}
                      onChange={(event) => setRecipeSearch(event.target.value)}
                    />
                    <ul className="fc-checklist">
                      {mealList
                        .filter((meal) => {
                          const query = recipeSearch.trim().toLowerCase()
                          if (!query) {
                            return true
                          }
                          return (meal.name || "").toLowerCase().includes(query)
                        })
                        .map((meal) => (
                          <li key={meal.meal_id}>
                            <label>
                              <input
                                type="checkbox"
                                checked={!!recipeChecks[meal.meal_id]}
                                onChange={() =>
                                  setRecipeChecks((current) => ({
                                    ...current,
                                    [meal.meal_id]: !current[meal.meal_id],
                                  }))
                                }
                              />
                              <span>{meal.name}</span>
                            </label>
                          </li>
                        ))}
                    </ul>
                    <button type="button" className="fc-btn-accent" onClick={applyRecipes}>
                      Add
                    </button>
                  </div>
                ) : null}
                <div className="fc-meal-grid">
                  {cookbookMeals.map((meal) => (
                    <MealCard key={meal.meal_id} meal={meal} onOpen={openCookbookMeal} />
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
        {screen === "add" ? (
          <div className="fc-add">
            <h1 className="fc-title">{editingMealId ? "Edit" : "Add"}</h1>
            <div className="fc-sources">
              <button
                type="button"
                className={source === "write" ? "fc-source is-selected" : "fc-source"}
                onClick={() => setSource("write")}
              >
                <span className="fc-source-title">Write it</span>
                <span className="fc-source-copy">Type the recipe yourself.</span>
              </button>
              <button
                type="button"
                className={source === "link" ? "fc-source is-selected" : "fc-source"}
                onClick={() => setSource("link")}
              >
                <span className="fc-source-title">Paste a link</span>
                <span className="fc-source-copy">Pull a recipe from a URL.</span>
              </button>
              <button
                type="button"
                className={source === "photo" ? "fc-source is-selected" : "fc-source"}
                onClick={() => setSource("photo")}
              >
                <span className="fc-source-title">Photo of a card</span>
                <span className="fc-source-copy">Read a photo of a card.</span>
              </button>
            </div>
            {source === "link" && !serverDraft ? (
              <div className="fc-draft">
                <input
                  id="fc-url"
                  className="fc-field"
                  type="url"
                  value={linkUrl}
                  aria-label="URL"
                  onChange={(event) => setLinkUrl(event.target.value)}
                />
                <button type="button" className="fc-btn-accent fc-save" onClick={getRecipe}>
                  Get recipe
                </button>
              </div>
            ) : source === "photo" && !serverDraft ? (
              <div className="fc-draft">
                <input
                  className="fc-file"
                  type="file"
                  accept="image/png,image/jpeg,image/gif,image/webp"
                  aria-label="Photo of a card"
                  onChange={onCardPhoto}
                />
                <button type="button" className="fc-btn-accent fc-save" onClick={extractCard}>
                  Extract
                </button>
              </div>
            ) : (
              <div className="fc-draft">
                <div className="fc-photo-zone">
                  {photoPreview ? (
                    <img alt="" src={photoPreview} />
                  ) : (
                    <div className="fc-photo-empty" />
                  )}
                  <input
                    className="fc-file"
                    type="file"
                    accept="image/png,image/jpeg,image/gif,image/webp"
                    aria-label="Photo"
                    onChange={onPhoto}
                  />
                  {photoError ? <p className="fc-photo-error">{photoError}</p> : null}
                  {photoPreview ? (
                    <button type="button" className="fc-btn-text" onClick={removePhoto}>
                      Remove photo
                    </button>
                  ) : null}
                </div>
                <label className="fc-form-label" htmlFor="fc-name">
                  Name
                </label>
                <input
                  id="fc-name"
                  className="fc-field"
                  type="text"
                  value={formName}
                  aria-label="Name"
                  onChange={(event) => setFormName(event.target.value)}
                />
                <h2 className="fc-label">Ingredients</h2>
                {ingredientLines.map((line, index) => (
                  <div className="fc-line-row" key={index}>
                    <input
                      className="fc-field"
                      type="text"
                      value={line}
                      aria-label={"Ingredient " + (index + 1)}
                      onChange={(event) => updateLine(setIngredientLines, index, event.target.value)}
                    />
                    <button
                      type="button"
                      className="fc-btn-text fc-line-remove"
                      onClick={() => removeLine(setIngredientLines, index)}
                    >
                      Remove
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  className="fc-btn-text fc-add-line"
                  onClick={() => setIngredientLines((rows) => rows.concat(""))}
                >
                  Add line
                </button>
                <h2 className="fc-label">Steps</h2>
                {stepRows.map((line, index) => (
                  <div className="fc-line-row" key={index}>
                    <span className="fc-step-num">{index + 1}</span>
                    <input
                      className="fc-field"
                      type="text"
                      value={line}
                      aria-label={"Step " + (index + 1)}
                      onChange={(event) => updateLine(setStepRows, index, event.target.value)}
                    />
                    <button
                      type="button"
                      className="fc-btn-text fc-line-remove"
                      onClick={() => removeLine(setStepRows, index)}
                    >
                      Remove
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  className="fc-btn-text fc-add-line"
                  onClick={() => setStepRows((rows) => rows.concat(""))}
                >
                  Add step
                </button>
                {cookbookList.length ? (
                  <div className="fc-form-block">
                    <h2 className="fc-label">Cookbooks</h2>
                    <div className="fc-chips">
                      {cookbookList.map((cookbook) => (
                        <button
                          key={cookbook.cookbook_id}
                          type="button"
                          className={
                            formCookbookIds.includes(cookbook.cookbook_id)
                              ? "fc-chip is-filled"
                              : "fc-chip"
                          }
                          onClick={() => toggleCookbook(cookbook.cookbook_id)}
                        >
                          {cookbook.name}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}
                <div className="fc-form-block">
                  <h2 className="fc-label">Primary tags</h2>
                  {primaryTags.length ? (
                    <div className="fc-chips">
                      {primaryTags.map((tag) => (
                        <button
                          key={tag}
                          type="button"
                          className="fc-chip is-filled"
                          aria-label={"Remove " + tag}
                          onClick={() =>
                            setPrimaryTags((current) => current.filter((item) => item !== tag))
                          }
                        >
                          {tag}
                        </button>
                      ))}
                    </div>
                  ) : null}
                  <div className="fc-line-row">
                    <input
                      id="fc-primary-tag"
                      className="fc-field"
                      type="text"
                      aria-label="Primary tag"
                      placeholder="Add a tag"
                      value={primaryInput}
                      onChange={(event) => setPrimaryInput(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault()
                          addPrimary(primaryInput)
                        }
                      }}
                    />
                    <button
                      type="button"
                      className="fc-btn-text"
                      onClick={() => addPrimary(primaryInput)}
                    >
                      Add
                    </button>
                  </div>
                  <label className="fc-form-label" htmlFor="fc-tags">
                    More tags
                  </label>
                  <input
                    id="fc-tags"
                    className="fc-field"
                    type="text"
                    aria-label="More tags"
                    placeholder="comma separated"
                    value={tagsInput}
                    onChange={(event) => setTagsInput(event.target.value)}
                  />
                </div>
                <div className="fc-more">
                  <button
                    type="button"
                    className="fc-btn-text"
                    aria-expanded={moreOpen}
                    onClick={() => setMoreOpen((open) => !open)}
                  >
                    More
                  </button>
                  {moreOpen ? (
                    <div className="fc-more-body">
                      <label className="fc-form-label" htmlFor="fc-category">
                        Category
                      </label>
                      <select
                        id="fc-category"
                        className="fc-field"
                        aria-label="Category"
                        value={formCategory}
                        onChange={(event) => setFormCategory(event.target.value)}
                      >
                        {CATEGORIES.filter(([value]) => value !== "all").map(([value, label]) => (
                          <option key={value} value={value}>
                            {label}
                          </option>
                        ))}
                      </select>
                      <label className="fc-form-label" htmlFor="fc-prep">
                        Prep time
                      </label>
                      <input
                        id="fc-prep"
                        className="fc-field"
                        type="number"
                        aria-label="Prep time"
                        value={prepTime}
                        onChange={(event) => setPrepTime(event.target.value)}
                      />
                      <label className="fc-form-label" htmlFor="fc-servings">
                        Servings
                      </label>
                      <input
                        id="fc-servings"
                        className="fc-field"
                        type="number"
                        aria-label="Servings"
                        value={servingsInput}
                        onChange={(event) => setServingsInput(event.target.value)}
                      />
                      <label className="fc-form-label" htmlFor="fc-calories">
                        Calories
                      </label>
                      <input
                        id="fc-calories"
                        className="fc-field"
                        type="number"
                        aria-label="Calories"
                        value={caloriesInput}
                        onChange={(event) => setCaloriesInput(event.target.value)}
                      />
                      <div className="fc-form-label">Rating</div>
                      <div className="fc-rate">
                        {[1, 2, 3, 4, 5].map((value) => (
                          <button
                            key={value}
                            type="button"
                            className={
                              formRating != null && value <= formRating
                                ? "fc-rate-star is-on"
                                : "fc-rate-star"
                            }
                            aria-label={"Rate " + value}
                            onClick={() => clickStar(value)}
                          >
                            ★
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>
                {rawText.trim() ? (
                  <details className="fc-extracted">
                    <summary>Extracted text</summary>
                    <pre>{rawText}</pre>
                  </details>
                ) : null}
                <button
                  type="button"
                  className="fc-btn-accent fc-save"
                  onClick={saveMeal}
                  disabled={saving}
                >
                  Save meal
                </button>
                {serverDraft ? (
                  <button type="button" className="fc-btn-text" onClick={cancelDraft}>
                    Cancel
                  </button>
                ) : null}
              </div>
            )}
          </div>
        ) : null}
      </div>
    </div>
  )
}
