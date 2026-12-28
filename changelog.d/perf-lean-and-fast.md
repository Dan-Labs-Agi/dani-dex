### Changed

- The desktop app opens faster and uses less memory. It also takes less space on the disk: about
  70 MB less on Linux.
- The agent pictures move only while you can see them and use the window.
- A change to another chat blocks the window for less time, most of all when you go through many chats.

### Fixed

- A window with many agents no longer keeps the processor busy while nothing happens. The pictures of
  agents below the visible part of the sidebar kept their motion.
- The app now quits at once when the account service does not answer. Before, it could stay open in
  the background for up to 15 seconds, and a new start showed its window only after that.
