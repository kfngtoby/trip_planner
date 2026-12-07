import Foundation
import Capacitor
import Vision
import UIKit

/// $0 On-Device Apple Vision Receipt OCR Plugin for Capacitor iOS.
/// Runs VNRecognizeTextRequest entirely on the Neural Engine / CPU with zero cloud costs
/// and zero image data leaving the device.
@objc(TripVisionOCRPlugin)
public class TripVisionOCRPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "TripVisionOCRPlugin"
    public let jsName = "TripVisionOCR"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "recognizeText", returnType: CAPPluginReturnPromise)
    ]

    private let visionQueue = DispatchQueue(label: "app.tripcompanion.vision.ocr", qos: .userInitiated)

    @objc func recognizeText(_ call: CAPPluginCall) {
        guard let b64 = call.getString("imageBase64"), !b64.isEmpty else {
            call.reject("Missing imageBase64 payload")
            return
        }
        guard let data = Data(base64Encoded: b64, options: .ignoreUnknownCharacters),
              let image = UIImage(data: data),
              let cgImage = image.cgImage else {
            call.reject("Invalid base64 image data")
            return
        }

        let levelStr = call.getString("recognitionLevel") ?? "accurate"
        let languages = call.getArray("languages", String.self) ?? ["ja-JP", "zh-Hant", "zh-Hans", "en-US", "ko-KR"]
        let useCorrection = call.getBool("usesLanguageCorrection") ?? true

        visionQueue.async {
            let request = VNRecognizeTextRequest { req, error in
                if let error = error {
                    call.reject("Apple Vision recognition failed: \(error.localizedDescription)")
                    return
                }

                let observations = (req.results as? [VNRecognizedTextObservation]) ?? []
                var lines: [[String: Any]] = []
                var fullLines: [String] = []

                // Sort top-to-bottom (Vision coordinates use bottom-left origin)
                let sorted = observations.sorted { lhs, rhs in
                    let dy = lhs.boundingBox.midY - rhs.boundingBox.midY
                    if abs(dy) > 0.015 { return lhs.boundingBox.midY > rhs.boundingBox.midY }
                    return lhs.boundingBox.minX < rhs.boundingBox.minX
                }

                for obs in sorted {
                    guard let candidate = obs.topCandidates(1).first else { continue }
                    let text = candidate.string.trimmingCharacters(in: .whitespacesAndNewlines)
                    guard !text.isEmpty else { continue }
                    fullLines.append(text)
                    let box = obs.boundingBox
                    lines.append([
                        "text": text,
                        "confidence": Double(candidate.confidence),
                        "bbox": [
                            "x0": Double(box.minX * 1000.0),
                            "y0": Double((1.0 - box.maxY) * 1000.0),
                            "x1": Double(box.maxX * 1000.0),
                            "y1": Double((1.0 - box.minY) * 1000.0)
                        ]
                    ])
                }

                let joined = fullLines.joined(separator: "\n")
                var response: [String: Any] = [
                    "text": joined,
                    "lines": lines,
                    "engine": "apple-vision"
                ]
                if let parsed = Self.extractReceiptSummary(from: fullLines) {
                    response["parsed"] = parsed
                }
                call.resolve(response)
            }

            request.recognitionLevel = (levelStr == "fast") ? .fast : .accurate
            request.recognitionLanguages = languages
            request.usesLanguageCorrection = useCorrection
            if #available(iOS 16.0, *) {
                request.automaticallyDetectsLanguage = true
            }

            let handler = VNImageRequestHandler(cgImage: cgImage, options: [:])
            do {
                try handler.perform([request])
            } catch {
                call.reject("Failed to execute Vision request: \(error.localizedDescription)")
            }
        }
    }

    /// Lightweight heuristic total & currency extractor executed on-device in <1ms.
    private static func extractReceiptSummary(from lines: [String]) -> [String: Any]? {
        let joined = lines.joined(separator: "\n")
        let currency: String
        if joined.contains("¥") || joined.contains("￥") || joined.contains("円") || joined.uppercased().contains("JPY") {
            currency = "JPY"
        } else if joined.uppercased().contains("HK$") || joined.uppercased().contains("HKD") {
            currency = "HKD"
        } else if joined.contains("$") || joined.uppercased().contains("USD") {
            currency = "USD"
        } else if joined.contains("€") || joined.uppercased().contains("EUR") {
            currency = "EUR"
        } else {
            currency = "JPY"
        }

        let totalKeywords = ["合計", "総計", "お会計", "請求", "小計", "總計", "TOTAL", "AMOUNT DUE", "BALANCE DUE", "GRAND TOTAL"]
        let numRegex = try? NSRegularExpression(pattern: "(?:¥|￥|HK\\$|\\$|€)?\\s*([0-9]{1,3}(?:,[0-9]{3})+(?:\\.[0-9]{1,2})?|[0-9]+(?:\\.[0-9]{1,2})?)")

        var bestAmount: Double = 0
        for line in lines.reversed() {
            let upper = line.uppercased()
            let matchesKeyword = totalKeywords.contains { upper.contains($0) }
            guard matchesKeyword, let regex = numRegex else { continue }
            let range = NSRange(line.startIndex..., in: line)
            let matches = regex.matches(in: line, range: range)
            if let last = matches.last, let numRange = Range(last.range(at: 1), in: line) {
                let raw = line[numRange].replacingOccurrences(of: ",", with: "")
                if let val = Double(raw), val > 0, val < 10_000_000 {
                    bestAmount = val
                    break
                }
            }
        }

        guard bestAmount > 0 else { return nil }
        let merchant = lines.first?.prefix(60).description ?? ""
        return [
            "amount": bestAmount,
            "currency": currency,
            "merchant": merchant,
            "category": "Food"
        ]
    }
}
