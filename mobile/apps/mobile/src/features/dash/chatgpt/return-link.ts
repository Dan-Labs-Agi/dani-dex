/** The scheme in `app.json` that the sign-in page redirects to. */
export const SIGN_IN_RETURN = "run.openbot.signin://complete";

export const isChatGptSignInReturn = (path: string): boolean => path.startsWith("run.openbot.signin:");
