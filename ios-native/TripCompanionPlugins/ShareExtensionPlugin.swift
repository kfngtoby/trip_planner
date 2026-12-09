import Foundation
import Capacitor

/// Native iOS Share Extension & SSRF-hardened Short-Link Intake Plugin.
@objc(TripShareIntakePlugin)
public class TripShareIntakePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "TripShareIntakePlugin"
    public let jsName = "TripShareIntake"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "consumePendingShare", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "resolveShortLink", returnType: CAPPluginReturnPromise)
    ]

    private static let appGroupSuite = "group.app.tripcompanion.shared"
    private static let pendingKey = "pending_shared_place_v1"

    private static let maxUrlLength = 1024
    private static let googleTldPattern = #"^(?:www\.|maps\.)?google\.(?:com|co\.jp|com\.hk|com\.tw|co\.uk|com\.sg|com\.au|ca|de|fr|it|es|nl|co\.kr|com\.my|com\.th|com\.vn|com\.ph|co\.id|co\.in|com\.br|com\.mx|ch|at|se|no|dk|fi|pl|cz|pt|be|ie|co\.nz)$"#

    fileprivate static func isAllowedMapUrl(_ url: URL?) -> URL? {
        guard let url = url,
              url.absoluteString.count <= maxUrlLength,
              let scheme = url.scheme?.lowercased(), scheme == "https",
              url.user == nil, url.password == nil,
              url.port == nil || url.port == 443,
              let host = url.host?.lowercased() else {
            return nil
        }
        let path = url.path.isEmpty ? "/" : url.path
        let allowed =
            host == "maps.app.goo.gl"
            || (host == "goo.gl" && path.hasPrefix("/maps"))
            || (host == "g.co" && (path.hasPrefix("/kgs") || path.hasPrefix("/maps")))
            || host == "maps.apple.com"
            || host == "xhslink.com"
            || (host.range(of: googleTldPattern, options: .regularExpression) != nil && path.hasPrefix("/maps"))
        return allowed ? url : nil
    }

    fileprivate static func extractConsentContinueUrl(_ url: URL?) -> URL? {
        guard let url = url,
              url.host?.lowercased() == "consent.google.com",
              let comps = URLComponents(url: url, resolvingAgainstBaseURL: false),
              let cont = comps.queryItems?.first(where: { $0.name == "continue" })?.value else {
            return nil
        }
        return isAllowedMapUrl(URL(string: cont))
    }

    @objc func consumePendingShare(_ call: CAPPluginCall) {
        let defaults = UserDefaults(suiteName: Self.appGroupSuite)
        if let raw = defaults?.string(forKey: Self.pendingKey), !raw.isEmpty {
            defaults?.removeObject(forKey: Self.pendingKey)
            defaults?.synchronize()
            call.resolve(["payload": raw])
            return
        }
        call.resolve(["payload": NSNull()])
    }

    private static func urlHasCoordinates(_ url: URL) -> Bool {
        let s = url.absoluteString
        let patterns = [
            #"!3d-?\d+\.\d+!4d-?\d+\.\d+"#,
            #"@-?\d+\.\d+,-?\d+\.\d+"#,
            #"[?&](?:ll|sll|q|query|destination|center)=-?\d+\.\d+(?:,|%2C)-?\d+\.\d+"#
        ]
        return patterns.contains { s.range(of: $0, options: .regularExpression) != nil }
    }

    private static func extractCoordsFromHtml(_ html: String) -> (Double, Double)? {
        let patterns = [
            #"!3d(-?\d{1,2}\.\d{3,})!4d(-?\d{1,3}\.\d{3,})"#,
            #"@(-?\d{1,2}\.\d{3,}),(-?\d{1,3}\.\d{3,})"#
        ]
        for pat in patterns {
            if let rx = try? NSRegularExpression(pattern: pat),
               let m = rx.firstMatch(in: html, range: NSRange(html.startIndex..., in: html)),
               m.numberOfRanges >= 3,
               let r1 = Range(m.range(at: 1), in: html),
               let r2 = Range(m.range(at: 2), in: html),
               let lat = Double(html[r1]),
               let lon = Double(html[r2]),
               abs(lat) <= 90, abs(lon) <= 180 {
                return (lat, lon)
            }
        }
        return nil
    }

    @objc func resolveShortLink(_ call: CAPPluginCall) {
        guard let rawUrl = call.getString("url")?.trimmingCharacters(in: .whitespacesAndNewlines),
              rawUrl.count <= Self.maxUrlLength,
              let targetUrl = Self.isAllowedMapUrl(URL(string: rawUrl)) else {
            call.reject("Unsupported or non-allowlisted map URL")
            return
        }

        let delegate = SafeRedirectDelegate()
        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForRequest = 6.0
        config.timeoutIntervalForResource = 8.0
        let session = URLSession(configuration: config, delegate: delegate, delegateQueue: nil)

        var req = URLRequest(url: targetUrl)
        req.httpMethod = "HEAD"
        req.setValue("TripCompanion-iOS/1.0", forHTTPHeaderField: "User-Agent")

        let task = session.dataTask(with: req) { _, response, error in
            if let error = error {
                session.finishTasksAndInvalidate()
                call.reject("Failed to resolve link: \(error.localizedDescription)")
                return
            }
            if let blockedErr = delegate.blockedError {
                session.finishTasksAndInvalidate()
                call.reject(blockedErr)
                return
            }
            let rawFinal = response?.url ?? targetUrl
            let finalUrl = Self.extractConsentContinueUrl(rawFinal) ?? Self.isAllowedMapUrl(rawFinal)
            guard let safeFinal = finalUrl else {
                session.finishTasksAndInvalidate()
                call.reject("Resolved redirect target exited allowlist")
                return
            }
            if Self.urlHasCoordinates(safeFinal) {
                session.finishTasksAndInvalidate()
                call.resolve(["finalUrl": safeFinal.absoluteString])
                return
            }
            // Fallback: bounded GET (up to 200KB) on allowlisted final URL to extract embedded !3d/!4d or @lat,lon
            var getReq = URLRequest(url: safeFinal)
            getReq.httpMethod = "GET"
            getReq.setValue("TripCompanion-iOS/1.0", forHTTPHeaderField: "User-Agent")
            getReq.setValue("bytes=0-204799", forHTTPHeaderField: "Range")
            let getTask = session.dataTask(with: getReq) { data, getResp, _ in
                defer { session.finishTasksAndInvalidate() }
                let resolvedUrl = Self.extractConsentContinueUrl(getResp?.url) ?? Self.isAllowedMapUrl(getResp?.url) ?? safeFinal
                var result: [String: Any] = ["finalUrl": resolvedUrl.absoluteString]
                if !Self.urlHasCoordinates(resolvedUrl), let data = data {
                    let bounded = data.prefix(204_800)
                    if let html = String(data: bounded, encoding: .utf8) ?? String(data: bounded, encoding: .isoLatin1),
                       let (lat, lon) = Self.extractCoordsFromHtml(html) {
                        result["lat"] = lat
                        result["lon"] = lon
                    }
                }
                call.resolve(result)
            }
            getTask.resume()
        }
        task.resume()
    }
}

private final class SafeRedirectDelegate: NSObject, URLSessionTaskDelegate {
    private var redirectCount = 0
    var blockedError: String?

    func urlSession(
        _ session: URLSession,
        task: URLSessionTask,
        willPerformHTTPRedirection response: HTTPURLResponse,
        newRequest request: URLRequest,
        completionHandler: @escaping (URLRequest?) -> Void
    ) {
        redirectCount += 1
        if redirectCount > 3 {
            blockedError = "Too many redirects"
            completionHandler(nil)
            return
        }
        if let contUrl = TripShareIntakePlugin.extractConsentContinueUrl(request.url) {
            var nextReq = URLRequest(url: contUrl)
            nextReq.httpMethod = "HEAD"
            completionHandler(nextReq)
            return
        }
        guard TripShareIntakePlugin.isAllowedMapUrl(request.url) != nil else {
            blockedError = "Redirect target not allowed"
            completionHandler(nil)
            return
        }
        completionHandler(request)
    }
}
