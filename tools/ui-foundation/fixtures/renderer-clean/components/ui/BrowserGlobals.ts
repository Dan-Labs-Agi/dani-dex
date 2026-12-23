// window.daniDex belongs in the application adapter.
export const documentation = "window.daniDex";
export const viewport = () => window.innerWidth;
export const platformAction = (props: { openbot: () => void }) => props.openbot();
