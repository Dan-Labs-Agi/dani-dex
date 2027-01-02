
// The Dash button for the Home Screen and for Control Center. `with-dash-widget.js` adds this to the
// widget bundle of expo-widgets, after `shortcuts/StartDash.swift`. Nothing here changes, so there is
// one entry and no timeline. iOS reads the names when the app is built, so they are English.

struct DashWidgetEntry: TimelineEntry {
  let date: Date
}

struct DashWidgetProvider: TimelineProvider {
  func placeholder(in context: Context) -> DashWidgetEntry { DashWidgetEntry(date: .now) }
  func getSnapshot(in context: Context, completion: @escaping (DashWidgetEntry) -> Void) {
    completion(DashWidgetEntry(date: .now))
  }
  func getTimeline(in context: Context, completion: @escaping (Timeline<DashWidgetEntry>) -> Void) {
    completion(Timeline(entries: [DashWidgetEntry(date: .now)], policy: .never))
  }
}

struct DashWidgetView: View {
  @Environment(\.widgetFamily) private var family

  var body: some View {
    if #available(iOS 17.0, *) {
      Button(intent: StartDashIntent()) { label }
        .buttonStyle(.plain)
        .containerBackground(.fill.tertiary, for: .widget)
    } else {
      // Before iOS 17 a widget can only open a link, and a link must not start the microphone.
      label.widgetURL(URL(string: "dani-dex://settings/dash"))
    }
  }

  @ViewBuilder private var label: some View {
    if family == .accessoryCircular {
      ZStack {
        AccessoryWidgetBackground()
        Image(systemName: "waveform").font(.title2)
      }
      .accessibilityLabel("Start Dash")
    } else {
      VStack(spacing: 10) {
        Image(systemName: "waveform").font(.system(size: 34, weight: .semibold))
        Text("Start Dash").font(.headline)
      }
      .frame(maxWidth: .infinity, maxHeight: .infinity)
      .contentShape(Rectangle())
    }
  }
}

struct DashStartWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "run.openbot.dash.start", provider: DashWidgetProvider()) { _ in DashWidgetView() }
      .configurationDisplayName("Dash")
      .description("Starts talking to Dash.")
      .supportedFamilies([.systemSmall, .accessoryCircular])
  }
}

@available(iOS 18.0, *)
struct DashStartControl: ControlWidget {
  var body: some ControlWidgetConfiguration {
    StaticControlConfiguration(kind: "run.openbot.dash.control") {
      ControlWidgetButton(action: StartDashIntent()) {
        Label("Start Dash", systemImage: "waveform")
      }
    }
    .displayName("Start Dash")
    .description("Starts talking to Dash.")
  }
}
