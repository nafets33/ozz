import streamlit as st
from ozz_auth import all_page_auth_signin
from master_cookbook.cookbook_db import MealDatabase, CookbookDatabase
from master_ozz.utils import ozz_master_root
from custom_family_cooks.host import render_family_cooks
import os


def main():
    st.set_page_config(
        page_title="Family Cooks",
        layout="wide",
        page_icon="🔪",
        initial_sidebar_state="collapsed",
    )
    all_page_auth_signin(page='cookbooks')
    meals_db_path = os.path.join(ozz_master_root(), "master_cookbook", "meals_db")
    cookbooks_db_path = os.path.join(ozz_master_root(), "master_cookbook", "cookbooks_db")

    # WORKER needs update to support per-user DBs
    # user_email = st.session_state.get('username', 'guest')
    # meals_db_path = os.path.join(ozz_master_root(), "master_cookbook", "meals_db", user_email)
    # cookbooks_db_path = os.path.join(ozz_master_root(), "master_cookbook", "cookbooks_db", user_email)
    # Create user-specific directories if they don't exist
    # os.makedirs(meals_db_path, exist_ok=True)
    # os.makedirs(cookbooks_db_path, exist_ok=True)

    render_family_cooks(MealDatabase(meals_db_path), CookbookDatabase(cookbooks_db_path))


if __name__ == "__main__":
    main()
