import Foundation
import Capacitor
import StoreKit

/// Native StoreKit 2 Capacitor Plugin for Trip Companion Pro subscriptions.
/// Returns Apple-signed JWS transaction representations to be verified server-side
/// by Cloudflare Worker (/api/entitlements/verify) before minting Pro JWT entitlements.
@objc(TripStoreKitPlugin)
public class TripStoreKitPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "TripStoreKitPlugin"
    public let jsName = "TripStoreKit"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "getProducts", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "purchase", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "restorePurchases", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getCurrentEntitlements", returnType: CAPPluginReturnPromise)
    ]

    private let defaultProductIds = [
        "com.tripcompanion.pro.monthly",
        "com.tripcompanion.pro.annual"
    ]

    @objc func getProducts(_ call: CAPPluginCall) {
        guard #available(iOS 15.0, *) else {
            call.reject("StoreKit 2 requires iOS 15.0+")
            return
        }
        let ids = call.getArray("productIds", String.self) ?? defaultProductIds
        Task {
            do {
                let products = try await Product.products(for: ids)
                let mapped: [[String: Any]] = products.map { p in
                    [
                        "id": p.id,
                        "displayName": p.displayName,
                        "description": p.description,
                        "displayPrice": p.displayPrice,
                        "price": NSDecimalNumber(decimal: p.price).doubleValue
                    ]
                }
                call.resolve(["products": mapped])
            } catch {
                call.reject("Failed to load StoreKit products: \(error.localizedDescription)")
            }
        }
    }

    @objc func purchase(_ call: CAPPluginCall) {
        guard #available(iOS 15.0, *) else {
            call.reject("StoreKit 2 requires iOS 15.0+")
            return
        }
        guard let productId = call.getString("productId"), !productId.isEmpty else {
            call.reject("Missing productId")
            return
        }
        Task {
            do {
                let products = try await Product.products(for: [productId])
                guard let product = products.first else {
                    call.reject("Product not found in App Store Connect: \(productId)")
                    return
                }
                let result = try await product.purchase()
                switch result {
                case .success(let verification):
                    switch verification {
                    case .verified(let transaction):
                        let jws = verification.jwsRepresentation
                        await transaction.finish()
                        call.resolve([
                            "purchased": true,
                            "productId": transaction.productID,
                            "transactionId": String(transaction.id),
                            "jwsRepresentation": jws
                        ])
                    case .unverified(_, let error):
                        call.reject("StoreKit transaction failed verification: \(error.localizedDescription)")
                    }
                case .userCancelled:
                    call.resolve(["purchased": false, "cancelled": true])
                case .pending:
                    call.resolve(["purchased": false, "pending": true])
                @unknown default:
                    call.reject("Unknown StoreKit purchase outcome")
                }
            } catch {
                call.reject("Purchase failed: \(error.localizedDescription)")
            }
        }
    }

    @objc func restorePurchases(_ call: CAPPluginCall) {
        guard #available(iOS 15.0, *) else {
            call.reject("StoreKit 2 requires iOS 15.0+")
            return
        }
        Task {
            do {
                try await AppStore.sync()
                let txs = await Self.collectActiveTransactions()
                call.resolve(["transactions": txs])
            } catch {
                call.reject("Failed to restore purchases: \(error.localizedDescription)")
            }
        }
    }

    @objc func getCurrentEntitlements(_ call: CAPPluginCall) {
        guard #available(iOS 15.0, *) else {
            call.reject("StoreKit 2 requires iOS 15.0+")
            return
        }
        Task {
            let txs = await Self.collectActiveTransactions()
            call.resolve(["transactions": txs])
        }
    }

    @available(iOS 15.0, *)
    private static func collectActiveTransactions() async -> [[String: Any]] {
        var list: [[String: Any]] = []
        for await result in Transaction.currentEntitlements {
            if case .verified(let tx) = result {
                list.append([
                    "productId": tx.productID,
                    "transactionId": String(tx.id),
                    "expirationDate": tx.expirationDate?.timeIntervalSince1970 ?? 0,
                    "jwsRepresentation": result.jwsRepresentation
                ])
            }
        }
        return list
    }
}
