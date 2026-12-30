package com.dash.agent

enum class Place { BUTTON, OPENER, FIELD }

/** Something on screen that can be touched. Edges are in 0..1000 coordinates. */
internal data class Element(
    val label: String, val left: Int, val top: Int, val right: Int, val bottom: Int,
    val place: Place = Place.BUTTON,
    val on: Boolean? = null,
    val clickable: Boolean = true,
)

/** What the safety checks, which run in TypeScript, need to know about the screen. */
internal data class ScreenInfo(
    val pkg: String?,
    val texts: List<String>,
    val focusedSecret: Boolean = false,
    val secretVisible: Boolean = focusedSecret,
    val locked: Boolean = false,
    val readable: Boolean = true,
) {
    companion object {
        val UNREADABLE = ScreenInfo(null, emptyList(), readable = false)
    }
}
