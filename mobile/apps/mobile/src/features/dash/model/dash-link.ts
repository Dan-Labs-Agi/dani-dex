/** What the widget opens before iOS 17. It only shows the screen: a link must not start the microphone. */
export const isDashLink = (path: string): boolean => /^dani-dex:\/\/settings\/dash$/u.test(path);
