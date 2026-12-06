import os
import json
import base64
from typing import List, Optional, Dict
from datetime import datetime
from dataclasses import dataclass, asdict, field

# Utility functions for managing meal images
def get_cookbook_images_dir() -> str:
    """Get the directory for storing cookbook images."""
    from master_ozz.utils import ozz_master_root
    images_dir = os.path.join(ozz_master_root(), "master_cookbook", "images")
    os.makedirs(images_dir, exist_ok=True)
    return images_dir


def save_meal_image(uploaded_file, meal_name: str, category: str) -> str:
    """
    Save uploaded image with unique ID based on meal name and category.
    
    Args:
        uploaded_file: Streamlit uploaded file object
        meal_name: Name of the meal
        category: Category of the meal
        
    Returns:
        Filename of saved image
    """
    images_dir = get_cookbook_images_dir()
    
    # Create unique filename: name_category_timestamp.extension
    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    name_slug = meal_name.lower().replace(" ", "_").replace("/", "_")
    category_slug = category.lower()
    
    # Get file extension
    file_ext = uploaded_file.name.split('.')[-1].lower()
    
    # Create filename
    filename = f"{name_slug}_{category_slug}_{timestamp}.{file_ext}"
    filepath = os.path.join(images_dir, filename)
    
    # Save the file
    with open(filepath, "wb") as f:
        f.write(uploaded_file.getbuffer())
    
    return filename


_IMAGE_EXTENSIONS = ("jpg", "jpeg", "png", "gif", "webp")


def save_image_bytes(data: bytes, original_name: str, meal_name: str, category: str) -> str:
    """Write image bytes. Returns the basename. Does not update meal JSON."""
    images_dir = get_cookbook_images_dir()
    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    name_slug = meal_name.lower().replace(" ", "_").replace("/", "_")
    category_slug = category.lower()
    suffix = os.path.splitext(original_name or "")[1].lstrip(".").lower()
    if suffix not in _IMAGE_EXTENSIONS:
        suffix = "jpg"
    filename = f"{name_slug}_{category_slug}_{timestamp}.{suffix}"
    filepath = os.path.join(images_dir, filename)
    with open(filepath, "wb") as handle:
        handle.write(data)
    return filename


def get_meal_image_path(image_filename: str) -> str:
    """
    Get the full path to a meal image.
    
    Args:
        image_filename: Filename of the image
        
    Returns:
        Full path to the image
    """
    try:
        if not image_filename:
            return None
        
        images_dir = get_cookbook_images_dir()
        return os.path.join(images_dir, image_filename)
    except Exception as e:
        print(f"Error getting image path: {e}")
        return None


_DATA_URL_MIME = {
    "jpg": "image/jpeg",
    "jpeg": "image/jpeg",
    "png": "image/png",
    "gif": "image/gif",
    "webp": "image/webp",
}


def image_file_to_data_url(image_filename: Optional[str]) -> Optional[str]:
    if not image_filename:
        return None
    path = get_meal_image_path(image_filename)
    if not path or not os.path.isfile(path):
        return None
    try:
        if os.path.getsize(path) > 1572864:
            return None
    except OSError:
        return None
    ext = os.path.splitext(image_filename)[1].lstrip(".").lower()
    mime = _DATA_URL_MIME.get(ext)
    if not mime:
        return None
    try:
        with open(path, "rb") as handle:
            encoded = base64.b64encode(handle.read()).decode("ascii")
    except OSError:
        return None
    return f"data:{mime};base64,{encoded}"


def delete_meal_image(image_filename: str) -> bool:
    """
    Delete a meal image file.
    
    Args:
        image_filename: Filename of the image to delete
        
    Returns:
        True if deleted successfully, False otherwise
    """
    if not image_filename:
        return False
    
    try:
        filepath = get_meal_image_path(image_filename)
        if filepath and os.path.exists(filepath):
            os.remove(filepath)
            return True
    except Exception as e:
        print(f"Error deleting image: {e}")
    
    return False

# Utility functions for managing meal images #


@dataclass
class Meal:
    """
    A class to represent a meal with all its details.
    """
    name: str
    category: str  # breakfast, lunch, dinner
    ingredients: List[str]
    description: str
    prep_instructions: str
    image_filename: Optional[str] = None  # Changed from image_path to image_filename
    other_tags: List[str] = field(default_factory=list)
    primary_tags: List[str] = field(default_factory=list)
    prep_time_minutes: Optional[int] = None
    servings: Optional[int] = None
    calories: Optional[int] = None
    created_date: str = field(default_factory=lambda: datetime.now().strftime("%Y-%m-%d"))
    meal_id: Optional[str] = None
    rating: Optional[float] = None  # User rating from 1.0 to 5.0

    # ...existing __post_init__, _generate_meal_id, to_dict, to_json, from_dict, from_json methods...
    
    def get_image_path(self) -> Optional[str]:
        """Get the full path to the meal's image."""
        return get_meal_image_path(self.image_filename)
    
    def delete_image(self) -> bool:
        """Delete the meal's image file."""
        return delete_meal_image(self.image_filename)


    def __post_init__(self):
        """Validate and set defaults after initialization."""
        # Validate category
        valid_categories = ['breakfast', 'lunch', 'dinner', 'snack', 'dessert']
        if self.category.lower() not in valid_categories:
            raise ValueError(f"Category must be one of {valid_categories}")
        
        self.category = self.category.lower()
        
        if self.rating is not None:
            if not isinstance(self.rating, int) or not (1 <= self.rating <= 5):
                raise ValueError("Rating must be an integer between 1 and 5")
        
        # Generate meal_id if not provided
        if not self.meal_id:
            self.meal_id = self._generate_meal_id()

    def _generate_meal_id(self) -> str:
        """Generate a unique meal ID based on name and timestamp."""
        timestamp = datetime.now().strftime("%Y%m%d%H%M%S")
        name_slug = self.name.lower().replace("/", "_").replace("\\", "_").replace(" ", "_")
        return f"{name_slug}_{timestamp}"

    def to_dict(self) -> Dict:
        """Convert meal to dictionary."""
        return asdict(self)

    def to_json(self) -> str:
        """Convert meal to JSON string."""
        return json.dumps(self.to_dict(), indent=2)

    @classmethod
    def from_dict(cls, data: Dict) -> 'Meal':
        """Create a Meal instance from a dictionary."""
        return cls(**data)

    @classmethod
    def from_json(cls, json_str: str) -> 'Meal':
        """Create a Meal instance from a JSON string."""
        data = json.loads(json_str)
        return cls.from_dict(data)

    def save_to_file(self, filepath: str):
        """Save meal to a JSON file."""
        os.makedirs(os.path.dirname(filepath), exist_ok=True)
        with open(filepath, 'w') as f:
            f.write(self.to_json())

    @classmethod
    def load_from_file(cls, filepath: str) -> 'Meal':
        """Load meal from a JSON file."""
        with open(filepath, 'r') as f:
            return cls.from_json(f.read())

    def update(self, **kwargs):
        """Update meal attributes."""
        for key, value in kwargs.items():
            if hasattr(self, key):
                setattr(self, key, value)

    def add_tag(self, tag: str):
        """Add a tag to other_tags."""
        if tag not in self.other_tags:
            self.other_tags.append(tag)

    def remove_tag(self, tag: str):
        """Remove a tag from other_tags."""
        if tag in self.other_tags:
            self.other_tags.remove(tag)

    def __str__(self) -> str:
        """String representation of the meal."""
        return f"{self.name} ({self.category}) - {len(self.ingredients)} ingredients"

    def set_rating(self, rating: int) -> bool:
        """
        Set the meal's star rating.
        
        Args:
            rating: Integer between 1-5
            
        Returns:
            True if rating was set successfully
        """
        if not isinstance(rating, int) or not (1 <= rating <= 5):
            return False
        self.rating = rating
        return True
    
    def get_rating_stars(self) -> str:
        """
        Get the star rating as emoji string.
        
        Returns:
            String of star emojis (e.g., "⭐⭐⭐⭐⭐")
        """
        if self.rating is None:
            return "☆☆☆☆☆"  # Empty stars
        return "⭐" * self.rating + "☆" * (5 - self.rating)


class MealDatabase:
    """
    A class to manage a collection of meals.
    """
    def __init__(self, db_path: str):
        self.db_path = db_path
        self.meals: Dict[str, Meal] = {}
        self._load_database()

    def _load_database(self):
        """Load all meals from the database directory."""
        if not os.path.exists(self.db_path):
            os.makedirs(self.db_path, exist_ok=True)
            return

        for filename in os.listdir(self.db_path):
            if filename.endswith('.json'):
                filepath = os.path.join(self.db_path, filename)
                try:
                    meal = Meal.load_from_file(filepath)
                    self.meals[meal.meal_id] = meal
                except Exception as e:
                    print(f"Error loading {filename}: {e}")

    def _meal_path(self, meal_id: str) -> str:
        return os.path.join(self.db_path, f"{meal_id}.json")

    def _unique_meal_id(self, meal: Meal) -> None:
        """Keep a second recipe saved in the same second from replacing the first file."""
        slug, _, stamp = meal.meal_id.rpartition("_")
        if not slug:
            slug, stamp = meal.meal_id, ""
        candidate = meal.meal_id
        n = 2
        while candidate in self.meals or os.path.exists(self._meal_path(candidate)):
            candidate = f"{slug}_{n}_{stamp}" if stamp else f"{meal.meal_id}_{n}"
            n += 1
        meal.meal_id = candidate

    def add_meal(self, meal: Meal) -> str:
        """Add a meal to the database."""
        self._unique_meal_id(meal)
        self.meals[meal.meal_id] = meal
        meal.save_to_file(self._meal_path(meal.meal_id))
        return meal.meal_id

    def get_meal(self, meal_id: str) -> Optional[Meal]:
        """Get a meal by ID."""
        return self.meals.get(meal_id)

    def delete_meal(self, meal_id: str) -> bool:
        """Delete a meal from the database."""
        if meal_id in self.meals:
            filepath = self._meal_path(meal_id)
            if os.path.exists(filepath):
                os.remove(filepath)
            del self.meals[meal_id]
            return True
        return False

    def update_meal(self, meal_id: str, **kwargs) -> bool:
        """Update a meal in the database."""
        meal = self.get_meal(meal_id)
        if meal:
            meal.update(**kwargs)
            meal.save_to_file(self._meal_path(meal_id))
            return True
        return False

    def search_by_category(self, category: str) -> List[Meal]:
        """Search meals by category."""
        return [meal for meal in self.meals.values() if meal.category == category.lower()]

    def search_by_tag(self, tag: str) -> List[Meal]:
        """Search meals by primary or secondary tag."""
        needle = tag.lower()
        return [
            meal
            for meal in self.meals.values()
            if needle in [t.lower() for t in meal.primary_tags]
            or needle in [t.lower() for t in meal.other_tags]
        ]

    def search_by_ingredient(self, ingredient: str) -> List[Meal]:
        """Search meals by ingredient."""
        ingredient_lower = ingredient.lower()
        return [
            meal for meal in self.meals.values() 
            if any(ingredient_lower in ing.lower() for ing in meal.ingredients)
        ]

    def search_by_name(self, name: str) -> List[Meal]:
        """Search meals by name (partial match)."""
        name_lower = name.lower()
        return [meal for meal in self.meals.values() if name_lower in meal.name.lower()]

    def get_all_meals(self) -> List[Meal]:
        """Get all meals."""
        return list(self.meals.values())

    def get_meal_count(self) -> int:
        """Get total number of meals."""
        return len(self.meals)

    def get_categories_summary(self) -> Dict[str, int]:
        """Get count of meals per category."""
        summary = {}
        for meal in self.meals.values():
            summary[meal.category] = summary.get(meal.category, 0) + 1
        return summary

    def search_by_rating(self, min_rating: int) -> List[Meal]:
        """
        Search meals by minimum rating.
        
        Args:
            min_rating: Minimum star rating (1-5)
            
        Returns:
            List of meals with rating >= min_rating
        """
        return [
            meal for meal in self.meals.values() 
            if meal.rating is not None and meal.rating >= min_rating
        ]
    
    def get_top_rated_meals(self, limit: int = 10) -> List[Meal]:
        """
        Get top rated meals.
        
        Args:
            limit: Maximum number of meals to return
            
        Returns:
            List of meals sorted by rating (highest first)
        """
        rated_meals = [m for m in self.meals.values() if m.rating is not None]
        return sorted(rated_meals, key=lambda m: m.rating, reverse=True)[:limit]
    
    def get_average_rating(self) -> float:
        """Get average rating across all rated meals."""
        rated_meals = [m for m in self.meals.values() if m.rating is not None]
        if not rated_meals:
            return 0.0
        return sum(m.rating for m in rated_meals) / len(rated_meals)

@dataclass
class Cookbook:
    """
    A class to represent a cookbook that contains multiple meals.
    """
    name: str
    description: str
    meal_ids: List[str] = field(default_factory=list)
    created_date: str = field(default_factory=lambda: datetime.now().strftime("%Y-%m-%d"))
    cookbook_id: Optional[str] = None
    tags: List[str] = field(default_factory=list)
    
    def __post_init__(self):
        if self.cookbook_id is None:
            self.cookbook_id = self._generate_cookbook_id()
    
    def _generate_cookbook_id(self) -> str:
        """Generate a unique ID for the cookbook."""
        import hashlib
        unique_string = f"{self.name}_{self.created_date}_{datetime.now().timestamp()}"
        return hashlib.md5(unique_string.encode()).hexdigest()[:12]
    
    def add_meal(self, meal_id: str):
        """Add a meal to this cookbook."""
        if meal_id not in self.meal_ids:
            self.meal_ids.append(meal_id)
    
    def remove_meal(self, meal_id: str):
        """Remove a meal from this cookbook."""
        if meal_id in self.meal_ids:
            self.meal_ids.remove(meal_id)
    
    def to_dict(self) -> dict:
        """Convert cookbook to dictionary."""
        return asdict(self)
    
    def to_json(self) -> str:
        """Convert cookbook to JSON string."""
        return json.dumps(self.to_dict(), indent=2)
    
    @classmethod
    def from_dict(cls, data: dict) -> 'Cookbook':
        """Create Cookbook from dictionary."""
        return cls(**data)
    
    @classmethod
    def from_json(cls, json_str: str) -> 'Cookbook':
        """Create Cookbook from JSON string."""
        return cls.from_dict(json.loads(json_str))


class CookbookDatabase:
    """
    A class to manage multiple cookbooks.
    """
    def __init__(self, db_path: str):
        self.db_path = db_path
        os.makedirs(db_path, exist_ok=True)
        self.cookbooks: Dict[str, Cookbook] = {}
        self.load_all_cookbooks()
    
    def load_all_cookbooks(self):
        """Load all cookbooks from the database directory."""
        for filename in os.listdir(self.db_path):
            if filename.endswith('.json'):
                filepath = os.path.join(self.db_path, filename)
                try:
                    with open(filepath, 'r') as f:
                        cookbook = Cookbook.from_json(f.read())
                        self.cookbooks[cookbook.cookbook_id] = cookbook
                except Exception as e:
                    print(f"Error loading cookbook {filename}: {e}")
    
    def add_cookbook(self, cookbook: Cookbook) -> bool:
        """Add a new cookbook to the database."""
        try:
            self.cookbooks[cookbook.cookbook_id] = cookbook
            self._save_cookbook(cookbook)
            return True
        except Exception as e:
            print(f"Error adding cookbook: {e}")
            return False
    
    def _save_cookbook(self, cookbook: Cookbook):
        """Save a cookbook to disk."""
        filepath = os.path.join(self.db_path, f"{cookbook.cookbook_id}.json")
        with open(filepath, 'w') as f:
            f.write(cookbook.to_json())
    
    def get_cookbook(self, cookbook_id: str) -> Optional[Cookbook]:
        """Get a cookbook by ID."""
        return self.cookbooks.get(cookbook_id)
    
    def get_all_cookbooks(self) -> List[Cookbook]:
        """Get all cookbooks."""
        return list(self.cookbooks.values())
    
    def update_cookbook(self, cookbook_id: str, **kwargs) -> bool:
        """Update a cookbook's fields."""
        if cookbook_id in self.cookbooks:
            cookbook = self.cookbooks[cookbook_id]
            for key, value in kwargs.items():
                if hasattr(cookbook, key):
                    setattr(cookbook, key, value)
            self._save_cookbook(cookbook)
            return True
        return False
    
    def delete_cookbook(self, cookbook_id: str) -> bool:
        """Delete a cookbook."""
        if cookbook_id in self.cookbooks:
            filepath = os.path.join(self.db_path, f"{cookbook_id}.json")
            if os.path.exists(filepath):
                os.remove(filepath)
            del self.cookbooks[cookbook_id]
            return True
        return False
    
    def add_meal_to_cookbook(self, cookbook_id: str, meal_id: str) -> bool:
        """Add a meal to a cookbook."""
        cookbook = self.get_cookbook(cookbook_id)
        if cookbook:
            cookbook.add_meal(meal_id)
            self._save_cookbook(cookbook)
            return True
        return False
    
    def remove_meal_from_cookbook(self, cookbook_id: str, meal_id: str) -> bool:
        """Remove a meal from a cookbook."""
        cookbook = self.get_cookbook(cookbook_id)
        if cookbook:
            cookbook.remove_meal(meal_id)
            self._save_cookbook(cookbook)
            return True
        return False
    
    def get_cookbooks_for_meal(self, meal_id: str) -> List[Cookbook]:
        """Get all cookbooks that contain a specific meal."""
        return [cb for cb in self.cookbooks.values() if meal_id in cb.meal_ids]
    
    def get_cookbook_count(self) -> int:
        """Get total number of cookbooks."""
        return len(self.cookbooks)