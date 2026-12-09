import Foundation
import Capacitor
import MapKit
import CoreLocation

/// $0 Native Apple MapKit POI & Forward Geocoding Search Plugin for Capacitor iOS.
/// Runs free on-device / system MapKit framework with zero API key billing.
@objc(TripMapKitSearchPlugin)
public class TripMapKitSearchPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "TripMapKitSearchPlugin"
    public let jsName = "TripMapKitSearch"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "searchNearby", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "resolveQuery", returnType: CAPPluginReturnPromise)
    ]

    private func poiFilter(for category: String) -> MKPointOfInterestFilter? {
        switch category.lowercased() {
        case "food":
            return MKPointOfInterestFilter(including: [.restaurant, .cafe, .bakery, .brewery, .winery])
        case "sights":
            return MKPointOfInterestFilter(including: [.museum, .landmark, .nationalPark, .park, .theater])
        case "shopping":
            return MKPointOfInterestFilter(including: [.store])
        case "drugstore", "pharmacy":
            return MKPointOfInterestFilter(including: [.pharmacy])
        default:
            return nil
        }
    }

    private func formatAddress(_ placemark: MKPlacemark) -> String {
        let parts = [
            placemark.subThoroughfare,
            placemark.thoroughfare,
            placemark.subLocality,
            placemark.locality,
            placemark.administrativeArea
        ].compactMap { part -> String? in
            guard let clean = part?.trimmingCharacters(in: .whitespacesAndNewlines), !clean.isEmpty else {
                return nil
            }
            return clean
        }
        return parts.joined(separator: ", ")
    }

    private func serialize(items: [MKMapItem]) -> [[String: Any]] {
        return items.prefix(15).compactMap { item in
            let coord = item.placemark.coordinate
            guard CLLocationCoordinate2DIsValid(coord),
                  coord.latitude.isFinite,
                  coord.longitude.isFinite else {
                return nil
            }
            var entry: [String: Any] = [
                "name": (item.name ?? "").trimmingCharacters(in: .whitespacesAndNewlines),
                "address": formatAddress(item.placemark),
                "lat": coord.latitude,
                "lon": coord.longitude
            ]
            if let cat = item.pointOfInterestCategory?.rawValue {
                entry["category"] = cat
            }
            if let phone = item.phoneNumber?.trimmingCharacters(in: .whitespacesAndNewlines), !phone.isEmpty {
                entry["phone"] = phone
            }
            if let url = item.url, url.scheme?.lowercased() == "https" {
                entry["url"] = url.absoluteString
            }
            return entry
        }
    }

    private func executeSearch(request: MKLocalSearch.Request, call: CAPPluginCall) {
        let search = MKLocalSearch(request: request)
        search.start { [weak self] response, error in
            if let error = error {
                call.reject("MapKit search failed: \(error.localizedDescription)")
                return
            }
            let mapped = self?.serialize(items: response?.mapItems ?? []) ?? []
            call.resolve(["results": mapped])
        }
    }

    @objc func searchNearby(_ call: CAPPluginCall) {
        guard let lat = call.getDouble("lat"),
              let lon = call.getDouble("lon"),
              lat.isFinite, lon.isFinite,
              lat >= -90, lat <= 90,
              lon >= -180, lon <= 180 else {
            call.reject("Valid lat and lon are required")
            return
        }

        let category = (call.getString("category") ?? "all").trimmingCharacters(in: .whitespacesAndNewlines)
        let query = (call.getString("query") ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        let rawRadiusKm = call.getDouble("radiusKm") ?? 2.5
        let clampedKm = min(25.0, max(0.3, rawRadiusKm.isFinite ? rawRadiusKm : 2.5))
        let meters = clampedKm * 2000.0

        let request = MKLocalSearch.Request()
        if !query.isEmpty {
            request.naturalLanguageQuery = String(query.prefix(120))
        } else {
            switch category.lowercased() {
            case "food": request.naturalLanguageQuery = "restaurant cafe"
            case "sights": request.naturalLanguageQuery = "landmark museum"
            case "shopping": request.naturalLanguageQuery = "shopping store"
            case "drugstore", "pharmacy": request.naturalLanguageQuery = "pharmacy drugstore"
            case "hobby": request.naturalLanguageQuery = "hobby collectibles"
            default: request.naturalLanguageQuery = "points of interest"
            }
        }
        if let filter = poiFilter(for: category), query.isEmpty {
            request.pointOfInterestFilter = filter
        }
        request.region = MKCoordinateRegion(
            center: CLLocationCoordinate2D(latitude: lat, longitude: lon),
            latitudinalMeters: meters,
            longitudinalMeters: meters
        )

        executeSearch(request: request, call: call)
    }

    @objc func resolveQuery(_ call: CAPPluginCall) {
        guard let rawQuery = call.getString("query")?.trimmingCharacters(in: .whitespacesAndNewlines),
              !rawQuery.isEmpty else {
            call.reject("Query string is required")
            return
        }

        let request = MKLocalSearch.Request()
        request.naturalLanguageQuery = String(rawQuery.prefix(200))

        if let lat = call.getDouble("lat"),
           let lon = call.getDouble("lon"),
           lat.isFinite, lon.isFinite,
           lat >= -90, lat <= 90,
           lon >= -180, lon <= 180 {
            request.region = MKCoordinateRegion(
                center: CLLocationCoordinate2D(latitude: lat, longitude: lon),
                latitudinalMeters: 30000.0,
                longitudinalMeters: 30000.0
            )
        }

        executeSearch(request: request, call: call)
    }
}
