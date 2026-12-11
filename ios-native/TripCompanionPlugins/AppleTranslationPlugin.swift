import Foundation
import Capacitor
#if canImport(Translation)
import Translation
#endif

/// On-device iOS 18+ Translation bridge for Trip Companion.
/// Runs 100% locally via Apple's Translation framework — zero network egress.
@objc(AppleTranslationPlugin)
public class AppleTranslationPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "AppleTranslationPlugin"
    public let jsName = "AppleTranslation"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "isAvailable", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "translateBatch", returnType: CAPPluginReturnPromise)
    ]

    @objc func isAvailable(_ call: CAPPluginCall) {
        #if canImport(Translation)
        if #available(iOS 18.0, *) {
            call.resolve([
                "available": true,
                "onDevice": true,
                "engine": "apple-translation-ios18"
            ])
            return
        }
        #endif
        call.resolve([
            "available": false,
            "onDevice": false,
            "reason": "Requires iOS 18.0+ with Apple Translation framework"
        ])
    }

    @objc func translateBatch(_ call: CAPPluginCall) {
        guard let texts = call.getArray("texts", String.self), !texts.isEmpty else {
            call.resolve(["translations": []])
            return
        }
        let sourceCode = call.getString("source") ?? "en"
        let targetCode = call.getString("target") ?? "zh-Hant"

        #if canImport(Translation)
        if #available(iOS 18.0, *) {
            Task {
                do {
                    let source = Locale.Language(identifier: sourceCode)
                    let target = Locale.Language(identifier: targetCode)
                    let session = TranslationSession(installedSource: source, target: target)
                    let requests = texts.enumerated().map { idx, text in
                        TranslationSession.Request(sourceText: text, clientIdentifier: String(idx))
                    }
                    let responses = try await session.translations(from: requests)
                    var ordered = Array(repeating: "", count: texts.count)
                    for res in responses {
                        if let cid = res.clientIdentifier, let idx = Int(cid), idx < ordered.count {
                            ordered[idx] = res.targetText
                        }
                    }
                    call.resolve([
                        "translations": ordered,
                        "onDevice": true
                    ])
                } catch {
                    call.reject("On-device translation failed: \(error.localizedDescription)")
                }
            }
            return
        }
        #endif

        call.reject("On-device Apple Translation requires iOS 18.0+")
    }
}
