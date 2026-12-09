import UIKit
import UniformTypeIdentifiers

/// iOS Share Extension view controller that captures shared links/notes from Apple Maps,
/// Google Maps, or Xiaohongshu into the shared App Group queue and launches Trip Companion.
public final class ShareViewController: UIViewController {
    private static let appGroupSuite = "group.app.tripcompanion.shared"
    private static let pendingKey = "pending_shared_place_v1"
    private static let launchUrl = URL(string: "tripcompanion://import-share")

    private var didProcess = false

    public override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        guard !didProcess else { return }
        didProcess = true
        extractAndPersistShare()
    }

    private func extractAndPersistShare() {
        let items = (extensionContext?.inputItems as? [NSExtensionItem]) ?? []
        var providers: [NSItemProvider] = []
        for item in items {
            if let attachments = item.attachments {
                providers.append(contentsOf: attachments)
            }
        }

        guard !providers.isEmpty else {
            finishExtension()
            return
        }

        let group = DispatchGroup()
        let lock = NSLock()
        var capturedUrl = ""
        var capturedText = ""

        for provider in providers {
            if provider.hasItemConformingToTypeIdentifier(UTType.url.identifier) {
                group.enter()
                provider.loadItem(forTypeIdentifier: UTType.url.identifier, options: nil) { data, _ in
                    defer { group.leave() }
                    if let url = data as? URL {
                        lock.lock()
                        if capturedUrl.isEmpty { capturedUrl = String(url.absoluteString.prefix(2000)) }
                        lock.unlock()
                    }
                }
            }
            if provider.hasItemConformingToTypeIdentifier(UTType.plainText.identifier) {
                group.enter()
                provider.loadItem(forTypeIdentifier: UTType.plainText.identifier, options: nil) { data, _ in
                    defer { group.leave() }
                    if let text = data as? String {
                        lock.lock()
                        if capturedText.isEmpty { capturedText = String(text.prefix(2000)) }
                        lock.unlock()
                    }
                }
            }
        }

        group.notify(queue: .main) { [weak self] in
            self?.saveAndLaunch(urlString: capturedUrl, text: capturedText)
        }
    }

    private func saveAndLaunch(urlString: String, text: String) {
        if !urlString.isEmpty || !text.isEmpty {
            let payloadObj: [String: Any] = [
                "url": urlString,
                "text": text,
                "ts": Int(Date().timeIntervalSince1970 * 1000)
            ]
            if let jsonData = try? JSONSerialization.data(withJSONObject: payloadObj, options: []),
               let jsonStr = String(data: jsonData, encoding: .utf8),
               let defaults = UserDefaults(suiteName: Self.appGroupSuite) {
                defaults.set(jsonStr, forKey: Self.pendingKey)
                defaults.synchronize()
            }
        }

        if let url = Self.launchUrl {
            openHostApp(url: url)
        }
        finishExtension()
    }

    private func openHostApp(url: URL) {
        let selector = Selector(("openURL:"))
        var responder: UIResponder? = self
        while let current = responder {
            if current.responds(to: selector) {
                _ = current.perform(selector, with: url)
                break
            }
            responder = current.next
        }
    }

    private func finishExtension() {
        extensionContext?.completeRequest(returningItems: nil, completionHandler: nil)
    }
}
