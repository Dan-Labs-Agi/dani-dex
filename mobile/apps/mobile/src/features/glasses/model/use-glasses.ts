import { useCallback, useEffect, useRef, useState } from "react";
import { type Permission, PermissionsAndroid } from "react-native";
import {
  useMobileWorkspaceActions,
  useMobileWorkspaceSelector,
} from "@/features/workspace/context/mobile-workspace-context";
import { showsOnline } from "@/features/workspace/model/server-status";
import { type GlassesSettingsInput, type GlassesState, type GlassesStats, glassesNative } from "../glasses-native";
import { type GlassesPhoneReport, glassesPhoneRunner } from "./glasses-phone-runner";

const LOG_LINES = 150;

const PERMISSIONS: Permission[] = [
  PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
  PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
  PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
];

export interface GlassesController {
  state: GlassesState | null;
  /** Newest line first. */
  log: string[];
  /** The loudness of the glasses microphone, 0 to 100. */
  level: number;
  /** Null until the glasses send their first report. */
  stats: GlassesStats | null;
  /** True after the user refused the permissions that the last request asked for. */
  permissionsRefused: boolean;
  /** Asks for Nearby devices and Microphone when the app does not have them yet. */
  ensurePermissions: () => Promise<boolean>;
  /** Connects, or disconnects when Dani is already running. */
  toggleConnect: () => Promise<void>;
  /** Connects to the glasses at this address, which the scan found. */
  connectTo: (address: string) => Promise<void>;
  /** Saves some settings and keeps the others as they are. */
  save: (patch: Partial<GlassesSettingsInput>) => Promise<void>;
}

/**
 * Binds the screen to the glasses service while it is open. The service keeps running without the
 * screen: it holds the Bluetooth link and the Gemini session.
 */
export function useGlasses(): GlassesController {
  const [state, setState] = useState<GlassesState | null>(null);
  const [log, setLog] = useState<string[]>([]);
  const [level, setLevel] = useState(0);
  const [stats, setStats] = useState<GlassesStats | null>(null);
  const [permissionsRefused, setPermissionsRefused] = useState(false);
  const attached = state?.attached === true;
  const { askSideQuestion } = useMobileWorkspaceActions();
  const target = useMobileWorkspaceSelector((workspace) => {
    const server = workspace.servers.find((item) => showsOnline(item) && workspace.canAskSideQuestion(item.id));
    const agent = server ? workspace.agents.find((item) => item.serverId === server.id) : undefined;
    return server && agent ? { serverId: server.id, agentId: agent.id } : null;
  });
  const askRef = useRef({ target, askSideQuestion });
  askRef.current = { target, askSideQuestion };

  // The voice tool "ask my computer": the glasses voice asks, the Dani host answers, the voice reads it out.
  useEffect(() => {
    const native = glassesNative;
    if (!native) return;
    const subscription = native.addListener("onAskComputer", ({ id, text }) => {
      const { target: host, askSideQuestion: ask } = askRef.current;
      if (!host) {
        void native.answerAsk(id, "Your computer is offline right now.");
        return;
      }
      ask({ agentId: host.agentId, question: text, earlier: [] }, host.serverId)
        .then((answer) => native.answerAsk(id, answer || "It had no answer."))
        .catch(() => native.answerAsk(id, "Your computer could not answer."));
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    const native = glassesNative;
    if (!native) return;
    const subscriptions = [
      native.addListener("onState", setState),
      native.addListener("onLog", ({ line }) => setLog((lines) => [line, ...lines].slice(0, LOG_LINES))),
      native.addListener("onLevel", ({ level: next, ...counts }) => {
        setLevel(next);
        setStats(counts);
      }),
      native.addListener("onPhoneTask", ({ text }) => {
        const runner = glassesPhoneRunner();
        if (!runner) return void native.phoneTaskCancelled();
        const report: GlassesPhoneReport = {
          started: () => void native.phoneTaskStarted(),
          step: (app) => void native.phoneTaskStep(app),
          ended: (reason) => void native.phoneTaskEnded(reason),
          cancelled: () => void native.phoneTaskCancelled(),
        };
        runner.run(text, report);
      }),
      native.addListener("onStopPhoneTask", () => glassesPhoneRunner()?.stop()),
    ];
    void native.setPhoneTasksAvailable(glassesPhoneRunner() !== null);
    void native.attach().then(() => native.getState().then(setState));
    return () => {
      for (const subscription of subscriptions) subscription.remove();
      void native.detach();
    };
  }, []);

  // The service keeps the log while no screen is open, so read it once the screen is bound.
  useEffect(() => {
    if (!attached || !glassesNative) return;
    void glassesNative.getLog().then((text) => setLog(text ? text.split("\n") : []));
  }, [attached]);

  const ensurePermissions = useCallback(async () => {
    const native = glassesNative;
    if (!native) return false;
    if ((await native.getState()).permissionsGranted) return true;
    // Notifications are not required: they only show the notice while Dani runs in the background.
    const result = await PermissionsAndroid.requestMultiple([
      ...PERMISSIONS,
      PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
    ]);
    const granted = PERMISSIONS.every((permission) => result[permission] === PermissionsAndroid.RESULTS.GRANTED);
    setPermissionsRefused(!granted);
    setState(await native.getState());
    return granted;
  }, []);

  const connect = useCallback(
    async (address: string | null) => {
      const native = glassesNative;
      if (!native || !(await ensurePermissions())) return;
      try {
        await native.connect(address);
      } catch {
        // The phone refused to start the link. The log section shows why; do not crash the screen.
      }
    },
    [ensurePermissions],
  );

  const toggleConnect = useCallback(async () => {
    const native = glassesNative;
    if (!native) return;
    if ((await native.getState()).running) await native.disconnect();
    else await connect(null);
  }, [connect]);

  const save = useCallback(async (patch: Partial<GlassesSettingsInput>) => {
    const native = glassesNative;
    if (!native) return;
    const current = await native.getState();
    await native.saveSettings({
      model: current.model,
      voice: current.voice,
      search: current.search,
      backendUrl: current.backendUrl,
      ...patch,
    });
  }, []);

  return {
    state,
    log,
    level,
    stats,
    permissionsRefused,
    ensurePermissions,
    toggleConnect,
    connectTo: connect,
    save,
  };
}
