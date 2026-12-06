import { useEffect, useState } from "react"
import {
  ComponentProps,
  Streamlit,
  withStreamlitConnection,
} from "streamlit-component-lib"
import FamilyCooks from "./family_cooks.jsx"

function viewportHeight(): number {
  try {
    const frame = window.frameElement as HTMLElement | null
    const top = frame ? frame.getBoundingClientRect().top : 0
    return Math.max(640, window.parent.innerHeight - Math.max(top, 0) - 8)
  } catch (e) {
    return 720
  }
}

function Main(props: ComponentProps) {
  const args = props.args || {}
  const meals = args.meals || []
  const cookbooks = args.cookbooks || []
  const draft = args.draft ?? null
  const notice = args.notice ?? null
  const viewer = args.viewer || { is_admin: false }
  const [screen, setScreen] = useState("browse")

  useEffect(() => {
    const apply = () => {
      Streamlit.setFrameHeight(viewportHeight())
    }
    apply()
    const raf = window.requestAnimationFrame(apply)
    const onResize = () => apply()
    let parentListened = false
    try {
      window.parent.addEventListener("resize", onResize)
      parentListened = true
    } catch (e) {
      parentListened = false
    }
    return () => {
      window.cancelAnimationFrame(raf)
      if (!parentListened) {
        return
      }
      try {
        window.parent.removeEventListener("resize", onResize)
      } catch (e) {
        /* parent is cross-origin on the dev server */
      }
    }
  }, [screen])

  return (
    <FamilyCooks
      meals={meals}
      cookbooks={cookbooks}
      draft={draft}
      viewer={viewer}
      notice={notice}
      onScreen={setScreen}
    />
  )
}

export default withStreamlitConnection(Main)
