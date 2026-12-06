import os

import streamlit.components.v1 as components

_RELEASE = True
# _RELEASE = False

if not _RELEASE:
    _component_func = components.declare_component(
        "family_cooks",
        url="http://localhost:3000",
    )
else:
    parent_dir = os.path.dirname(os.path.abspath(__file__))
    build_dir = os.path.join(parent_dir, "frontend", "build")
    _component_func = components.declare_component(
        "family_cooks",
        path=build_dir,
    )


def family_cooks(meals, cookbooks, draft, viewer, notice, key="family_cooks"):
    component_value = _component_func(
        meals=meals,
        cookbooks=cookbooks,
        draft=draft,
        viewer=viewer,
        notice=notice,
        key=key,
        default=None,
    )
    return component_value
