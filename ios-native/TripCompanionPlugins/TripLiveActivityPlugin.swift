import Foundation
import Capacitor
#if canImport(ActivityKit)
import ActivityKit
#endif
#if canImport(WidgetKit) && canImport(SwiftUI)
import WidgetKit
import SwiftUI
#endif

#if canImport(ActivityKit)
@available(iOS 16.2, *)
public struct TripActivityAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        public var dayLabel: String
        public var nextStopName: String
        public var nextStopTime: String
        public var distanceMeters: Int
        public var visitedCount: Int
        public var totalCount: Int
        public var balanceSummary: String
        public var mode: String
    }

    public var tripId: String
    public var tripName: String
}
#endif

/// Capacitor iOS Plugin managing iPhone 15+ Dynamic Island & Lock Screen Live Activities via ActivityKit.
@objc(TripLiveActivityPlugin)
public class TripLiveActivityPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "TripLiveActivityPlugin"
    public let jsName = "TripLiveActivity"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "isSupported", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "startActivity", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "updateActivity", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "endActivity", returnType: CAPPluginReturnPromise)
    ]

    @objc func isSupported(_ call: CAPPluginCall) {
        #if canImport(ActivityKit)
        if #available(iOS 16.2, *) {
            call.resolve(["supported": ActivityAuthorizationInfo().areActivitiesEnabled])
            return
        }
        #endif
        call.resolve(["supported": false])
    }

    @objc func startActivity(_ call: CAPPluginCall) {
        #if canImport(ActivityKit)
        if #available(iOS 16.2, *) {
            guard ActivityAuthorizationInfo().areActivitiesEnabled else {
                call.reject("Live Activities are disabled in iOS Settings")
                return
            }
            let attributes = TripActivityAttributes(
                tripId: call.getString("tripId") ?? "",
                tripName: call.getString("tripName") ?? "Trip Companion"
            )
            let state = TripActivityAttributes.ContentState(
                dayLabel: call.getString("dayLabel") ?? "",
                nextStopName: call.getString("nextStopName") ?? "Next stop",
                nextStopTime: call.getString("nextStopTime") ?? "",
                distanceMeters: call.getInt("distanceMeters") ?? -1,
                visitedCount: call.getInt("visitedCount") ?? 0,
                totalCount: call.getInt("totalCount") ?? 0,
                balanceSummary: call.getString("balanceSummary") ?? "",
                mode: call.getString("mode") ?? "itinerary"
            )
            do {
                let content = ActivityContent(state: state, staleDate: Date().addingTimeInterval(3600))
                let activity = try Activity<TripActivityAttributes>.request(
                    attributes: attributes,
                    content: content,
                    pushType: nil
                )
                call.resolve(["activityId": activity.id, "started": true])
            } catch {
                call.reject("Could not start Live Activity: \(error.localizedDescription)")
            }
            return
        }
        #endif
        call.reject("ActivityKit requires iOS 16.2+")
    }

    @objc func updateActivity(_ call: CAPPluginCall) {
        #if canImport(ActivityKit)
        if #available(iOS 16.2, *) {
            let targetId = call.getString("activityId") ?? ""
            let state = TripActivityAttributes.ContentState(
                dayLabel: call.getString("dayLabel") ?? "",
                nextStopName: call.getString("nextStopName") ?? "Next stop",
                nextStopTime: call.getString("nextStopTime") ?? "",
                distanceMeters: call.getInt("distanceMeters") ?? -1,
                visitedCount: call.getInt("visitedCount") ?? 0,
                totalCount: call.getInt("totalCount") ?? 0,
                balanceSummary: call.getString("balanceSummary") ?? "",
                mode: call.getString("mode") ?? "itinerary"
            )
            Task {
                let activities = Activity<TripActivityAttributes>.activities
                guard let activity = activities.first(where: { targetId.isEmpty || $0.id == targetId }) else {
                    call.resolve(["updated": false])
                    return
                }
                let content = ActivityContent(state: state, staleDate: Date().addingTimeInterval(3600))
                await activity.update(content)
                call.resolve(["updated": true, "activityId": activity.id])
            }
            return
        }
        #endif
        call.resolve(["updated": false])
    }

    @objc func endActivity(_ call: CAPPluginCall) {
        #if canImport(ActivityKit)
        if #available(iOS 16.2, *) {
            let targetId = call.getString("activityId") ?? ""
            Task {
                for activity in Activity<TripActivityAttributes>.activities {
                    if targetId.isEmpty || activity.id == targetId {
                        await activity.end(nil, dismissalPolicy: .immediate)
                    }
                }
                call.resolve(["ended": true])
            }
            return
        }
        #endif
        call.resolve(["ended": true])
    }
}

#if canImport(ActivityKit) && canImport(WidgetKit) && canImport(SwiftUI)
@available(iOS 16.2, *)
public struct TripLiveActivityWidget: Widget {
    public init() {}

    public var body: some WidgetConfiguration {
        ActivityConfiguration(for: TripActivityAttributes.self) { context in
            // Lock Screen / Notification Banner presentation
            VStack(alignment: .leading, spacing: 6) {
                HStack {
                    Text(context.attributes.tripName)
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(.secondary)
                    Spacer()
                    Text("\(context.state.visitedCount)/\(context.state.totalCount)")
                        .font(.caption.monospacedDigit().weight(.bold))
                        .foregroundStyle(.teal)
                }
                Text(context.state.nextStopName)
                    .font(.headline)
                    .lineLimit(1)
                HStack(spacing: 12) {
                    if !context.state.nextStopTime.isEmpty {
                        Label(context.state.nextStopTime, systemImage: "clock")
                            .font(.caption.monospacedDigit())
                    }
                    if context.state.distanceMeters >= 0 {
                        let dist = context.state.distanceMeters < 1000
                            ? "\(context.state.distanceMeters) m"
                            : String(format: "%.1f km", Double(context.state.distanceMeters) / 1000.0)
                        Label(dist, systemImage: "location.fill")
                            .font(.caption.monospacedDigit())
                    }
                    Spacer()
                    if !context.state.balanceSummary.isEmpty {
                        Text(context.state.balanceSummary)
                            .font(.caption.monospacedDigit().weight(.semibold))
                    }
                }
            }
            .padding(14)
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    Label(context.state.dayLabel, systemImage: "map.fill")
                        .font(.caption2.weight(.semibold))
                        .foregroundStyle(.teal)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    Text("\(context.state.visitedCount)/\(context.state.totalCount)")
                        .font(.caption.monospacedDigit().weight(.bold))
                }
                DynamicIslandExpandedRegion(.bottom) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(context.state.nextStopName)
                            .font(.subheadline.weight(.bold))
                            .lineLimit(1)
                        HStack {
                            if !context.state.nextStopTime.isEmpty {
                                Text(context.state.nextStopTime)
                                    .font(.caption.monospacedDigit())
                                    .foregroundStyle(.secondary)
                            }
                            Spacer()
                            if !context.state.balanceSummary.isEmpty {
                                Text(context.state.balanceSummary)
                                    .font(.caption.monospacedDigit().weight(.semibold))
                            }
                        }
                    }
                }
            } compactLeading: {
                Image(systemName: "mappin.and.ellipse")
                    .foregroundStyle(.teal)
            } compactTrailing: {
                Text(context.state.nextStopTime.isEmpty
                     ? "\(context.state.visitedCount)/\(context.state.totalCount)"
                     : context.state.nextStopTime)
                    .font(.caption2.monospacedDigit().weight(.semibold))
            } minimal: {
                Image(systemName: "mappin.circle.fill")
                    .foregroundStyle(.teal)
            }
        }
    }
}
#endif
