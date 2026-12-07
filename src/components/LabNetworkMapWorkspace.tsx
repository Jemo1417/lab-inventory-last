import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  APIProvider,
  APILoadingStatus,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useApiLoadingStatus,
  useMap,
  useMapsLibrary,
} from "@vis.gl/react-google-maps";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Compass,
  ExternalLink,
  Loader2,
  MapPin,
  Navigation,
  Plus,
  Route as RouteIcon,
  Search,
  Trash2,
  X,
} from "lucide-react";
import type { User } from "firebase/auth";
import {
  firebaseAuth,
  getDriveConnectionInfo,
  initGoogleDriveAuth,
  signInWithGoogleDrive,
} from "../lib/googleDrive";
import {
  createLabSite,
  deleteLabSite,
  ensureUserProfile,
  subscribeLabSites,
  toggleLabSiteStatus,
  type LabSiteRecord,
} from "../lib/firebaseDb";
import {
  BLUEPRINT_LIMITS,
  validateLabSiteInput,
  type CourierPriority,
  type LabSiteType,
} from "../lib/firestoreValidation";
import {
  formatRouteDistance,
  formatRouteDuration,
  isMapsQuotaExceededError,
} from "../lib/workspaceHelpers";
import { FirestoreErrorBoundary } from "./FirestoreErrorBoundary";
import { GoogleSignInButton } from "./GoogleSignInButton";

const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY || "").trim();

// Default regional viewport (Abha / Asir Region); no place names or addresses hardcoded.
const DEFAULT_CENTER: google.maps.LatLngLiteral = {
  lat: 18.2164,
  lng: 42.5053,
};

type TravelModeOption = "DRIVING" | "WALKING" | "TWO_WHEELER";

interface ResolvedMapPlace {
  placeId: string;
  name: string;
  formattedAddress: string;
  location: google.maps.LatLngLiteral;
  rating?: number | null;
  phone?: string | null;
  googleMapsURI?: string | null;
}

interface RouteSummary {
  distanceMeters: number;
  durationMillis: number;
  originLabel: string;
  destinationLabel: string;
  travelMode: TravelModeOption;
}

const SITE_TYPE_LABELS: Record<LabSiteType, string> = {
  collection_hub: "نقطة سحب عينات",
  referral_lab: "مختبر مرجعي",
  hospital: "مستشفى / طوارئ",
  courier_depot: "محطة نقل عينات",
};

const TRAVEL_MODE_LABELS: Record<TravelModeOption, string> = {
  DRIVING: "سيارة نقل العينات",
  TWO_WHEELER: "مندوب سريع",
  WALKING: "سيراً على الأقدام",
};

function notifyMapsQuotaIfNeeded(err: unknown): boolean {
  if (isMapsQuotaExceededError(err)) {
    window.dispatchEvent(new CustomEvent("gmp-quota-exceeded"));
    return true;
  }
  return false;
}

function latLngToLiteral(
  loc: google.maps.LatLng | google.maps.LatLngLiteral | null | undefined
): google.maps.LatLngLiteral | null {
  if (!loc) return null;
  if (typeof (loc as google.maps.LatLng).lat === "function") {
    const fn = loc as google.maps.LatLng;
    return { lat: fn.lat(), lng: fn.lng() };
  }
  const lit = loc as google.maps.LatLngLiteral;
  if (typeof lit.lat === "number" && typeof lit.lng === "number") {
    return { lat: lit.lat, lng: lit.lng };
  }
  return null;
}

interface PlaceMarkerProps {
  place: ResolvedMapPlace;
  isSelected: boolean;
  pinBg: string;
  pinBorder: string;
  onSelect: (place: ResolvedMapPlace) => void;
  onCloseInfo: () => void;
  onSetOrigin: (place: ResolvedMapPlace) => void;
  onSetDestination: (place: ResolvedMapPlace) => void;
  onQuickSave: (place: ResolvedMapPlace) => void;
}

function PlaceMarkerWithInfo({
  place,
  isSelected,
  pinBg,
  pinBorder,
  onSelect,
  onCloseInfo,
  onSetOrigin,
  onSetDestination,
  onQuickSave,
}: PlaceMarkerProps) {
  const [markerRef, marker] = useAdvancedMarkerRef();

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={place.location}
        title={place.name}
        onClick={() => onSelect(place)}
      >
        <Pin background={pinBg} borderColor={pinBorder} glyphColor="#ffffff" />
      </AdvancedMarker>

      {isSelected && marker && (
        <InfoWindow anchor={marker} maxWidth={300} onCloseClick={onCloseInfo}>
          <div dir="rtl" className="text-right space-y-2 p-1 text-slate-900">
            <h3 className="text-sm font-bold leading-snug">{place.name}</h3>
            {place.formattedAddress && (
              <p className="text-xs text-slate-600 leading-relaxed">{place.formattedAddress}</p>
            )}
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              {typeof place.rating === "number" && (
                <span className="tabular-nums">التقييم: {place.rating.toFixed(1)}</span>
              )}
              {place.phone && (
                <>
                  <span aria-hidden="true">·</span>
                  <bdi dir="ltr" className="font-mono text-[11px]">
                    {place.phone}
                  </bdi>
                </>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5 pt-1">
              <button
                type="button"
                onClick={() => onSetOrigin(place)}
                className="px-2.5 py-1 rounded bg-slate-900 text-white text-[11px] font-semibold hover:bg-slate-800 cursor-pointer"
              >
                نقطة انطلاق
              </button>
              <button
                type="button"
                onClick={() => onSetDestination(place)}
                className="px-2.5 py-1 rounded bg-sky-600 text-white text-[11px] font-semibold hover:bg-sky-700 cursor-pointer"
              >
                وجهة العينة
              </button>
              <button
                type="button"
                onClick={() => onQuickSave(place)}
                className="px-2.5 py-1 rounded border border-slate-300 text-slate-700 text-[11px] font-semibold hover:bg-slate-100 cursor-pointer"
              >
                حفظ في السحابة
              </button>
              {place.googleMapsURI && (
                <a
                  href={place.googleMapsURI}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-sky-700 hover:underline"
                >
                  <span>خرائط Google</span>
                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                </a>
              )}
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

interface RouteOverlayProps {
  origin: ResolvedMapPlace | null;
  destination: ResolvedMapPlace | null;
  travelMode: TravelModeOption;
  onSummaryChange: (summary: RouteSummary | null) => void;
  onRouteError: (msg: string | null) => void;
  onLoadingChange: (loading: boolean) => void;
}

function CourierRouteOverlay({
  origin,
  destination,
  travelMode,
  onSummaryChange,
  onRouteError,
  onLoadingChange,
}: RouteOverlayProps) {
  const map = useMap();
  const routesLib = useMapsLibrary("routes");
  const polylinesRef = useRef<google.maps.Polyline[]>([]);

  useEffect(() => {
    polylinesRef.current.forEach((p) => p.setMap(null));
    polylinesRef.current = [];
    onRouteError(null);

    if (!origin || !destination) {
      onSummaryChange(null);
      onLoadingChange(false);
      return;
    }
    if (!routesLib || !map) return;

    let cancelled = false;
    onLoadingChange(true);

    const request = {
      origin: origin.location,
      destination: destination.location,
      travelMode,
      fields: ["path", "distanceMeters", "durationMillis", "viewport", "legs"],
    };

    const routeClass = routesLib.Route as unknown as {
      computeRoutes: (req: unknown) => Promise<{
        routes?: Array<{
          distanceMeters?: number;
          durationMillis?: number;
          viewport?: google.maps.LatLngBounds;
          createPolylines: () => google.maps.Polyline[];
        }>;
      }>;
    };

    routeClass
      .computeRoutes(request)
      .then((response) => {
        if (cancelled) return;
        onLoadingChange(false);
        const primaryRoute = response?.routes?.[0];
        if (!primaryRoute) {
          onSummaryChange(null);
          onRouteError("لم يتم العثور على مسار متاح بين النقطتين المحددتين.");
          return;
        }

        const newPolylines = primaryRoute.createPolylines();
        newPolylines.forEach((polyline) => {
          polyline.setOptions({
            strokeColor: "#0284c7",
            strokeWeight: 5,
            strokeOpacity: 0.9,
          });
          polyline.setMap(map);
        });
        polylinesRef.current = newPolylines;

        if (primaryRoute.viewport) {
          map.fitBounds(primaryRoute.viewport);
        }

        onSummaryChange({
          distanceMeters: primaryRoute.distanceMeters ?? 0,
          durationMillis: primaryRoute.durationMillis ?? 0,
          originLabel: origin.name,
          destinationLabel: destination.name,
          travelMode,
        });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        onLoadingChange(false);
        onSummaryChange(null);
        const isQuota = notifyMapsQuotaIfNeeded(err);
        onRouteError(
          isQuota
            ? "تم بلوغ الحد اليومي لخدمة حساب المسارات. يرجى مراجعة الإشعار أعلى الصفحة."
            : "تعذر حساب المسار حالياً. تأكد من الاتصال بالإنترنت ومن صلاحية النقطتين."
        );
      });

    return () => {
      cancelled = true;
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, [
    routesLib,
    map,
    origin,
    destination,
    travelMode,
    onSummaryChange,
    onRouteError,
    onLoadingChange,
  ]);

  return null;
}

interface InteractiveMapContentProps {
  firebaseUser: User | null;
  signingIn: boolean;
  onGoogleSignIn: () => void;
  savedSites: LabSiteRecord[];
  sitesLoading: boolean;
  onRefreshSitesError: string | null;
}

function InteractiveMapContent({
  firebaseUser,
  signingIn,
  onGoogleSignIn,
  savedSites,
  sitesLoading,
  onRefreshSitesError,
}: InteractiveMapContentProps) {
  const map = useMap();
  const placesLib = useMapsLibrary("places");
  const apiStatus = useApiLoadingStatus();

  // Places Autocomplete (New) with AutocompleteSessionToken
  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const [searchInput, setSearchInput] = useState("");
  const [suggestions, setSuggestions] = useState<google.maps.places.AutocompleteSuggestion[]>([]);
  const [searchingAutocomplete, setSearchingAutocomplete] = useState(false);

  // Live places returned strictly from Places API (New)
  const [livePlaces, setLivePlaces] = useState<ResolvedMapPlace[]>([]);
  const [selectedPlace, setSelectedPlace] = useState<ResolvedMapPlace | null>(null);
  const [nearbyBusy, setNearbyBusy] = useState<string | null>(null);
  const [searchNotice, setSearchNotice] = useState<string | null>(null);

  // Courier Routes API state
  const [routeOrigin, setRouteOrigin] = useState<ResolvedMapPlace | null>(null);
  const [routeDestination, setRouteDestination] = useState<ResolvedMapPlace | null>(null);
  const [travelMode, setTravelMode] = useState<TravelModeOption>("DRIVING");
  const [routeSummary, setRouteSummary] = useState<RouteSummary | null>(null);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);

  // Geolocation (explicit user consent only)
  const [locatingUser, setLocatingUser] = useState(false);

  // Save site to Firestore form
  const [siteLabel, setSiteLabel] = useState("");
  const [siteType, setSiteType] = useState<LabSiteType>("collection_hub");
  const [sitePlaceId, setSitePlaceId] = useState("");
  const [sitePriority, setSitePriority] = useState<CourierPriority>("stat");
  const [siteNotes, setSiteNotes] = useState("");
  const [siteFormError, setSiteFormError] = useState<string | null>(null);
  const [siteFormSuccess, setSiteFormSuccess] = useState<string | null>(null);
  const [savingSite, setSavingSite] = useState(false);

  // Delete confirmation modal
  const [pendingDeleteSite, setPendingDeleteSite] = useState<LabSiteRecord | null>(null);
  const [deletingSite, setDeletingSite] = useState(false);

  // Autocomplete effect using Places API (New)
  useEffect(() => {
    const trimmed = searchInput.trim();
    if (!placesLib || trimmed.length < 2) {
      setSuggestions([]);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const { AutocompleteSessionToken, AutocompleteSuggestion } = placesLib;
        if (!sessionTokenRef.current) {
          sessionTokenRef.current = new AutocompleteSessionToken();
        }
        setSearchingAutocomplete(true);
        const bounds = map?.getBounds();
        const req: google.maps.places.AutocompleteRequest = {
          input: trimmed,
          sessionToken: sessionTokenRef.current,
          ...(bounds ? { locationBias: bounds } : {}),
        };
        const res = await AutocompleteSuggestion.fetchAutocompleteSuggestions(req);
        if (!cancelled) {
          setSuggestions(res?.suggestions || []);
        }
      } catch (err) {
        if (!cancelled) {
          setSuggestions([]);
          notifyMapsQuotaIfNeeded(err);
        }
      } finally {
        if (!cancelled) setSearchingAutocomplete(false);
      }
    }, 280);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [placesLib, searchInput, map]);

  const upsertAndFocusPlace = useCallback(
    (resolved: ResolvedMapPlace, viewport?: google.maps.LatLngBounds | null) => {
      setLivePlaces((prev) => {
        const exists = prev.some((p) => p.placeId === resolved.placeId);
        return exists
          ? prev.map((p) => (p.placeId === resolved.placeId ? resolved : p))
          : [resolved, ...prev].slice(0, 25);
      });
      setSelectedPlace(resolved);
      if (map) {
        if (viewport) {
          map.fitBounds(viewport);
        } else {
          map.panTo(resolved.location);
          map.setZoom(15);
        }
      }
    },
    [map]
  );

  const handleSelectSuggestion = async (suggestion: google.maps.places.AutocompleteSuggestion) => {
    if (!placesLib || !suggestion.placePrediction) return;
    setSearchNotice(null);
    try {
      const place = suggestion.placePrediction.toPlace();
      await place.fetchFields({
        fields: [
          "id",
          "displayName",
          "formattedAddress",
          "location",
          "viewport",
          "nationalPhoneNumber",
          "rating",
          "googleMapsURI",
        ],
      });
      const loc = latLngToLiteral(place.location);
      if (!loc || !place.id) {
        setSearchNotice("تعذر تحديد إحداثيات هذا الموقع.");
        return;
      }
      const resolved: ResolvedMapPlace = {
        placeId: place.id,
        name: place.displayName || suggestion.placePrediction.text.text,
        formattedAddress: place.formattedAddress || "",
        location: loc,
        rating: typeof place.rating === "number" ? place.rating : null,
        phone: place.nationalPhoneNumber || null,
        googleMapsURI: place.googleMapsURI || null,
      };
      upsertAndFocusPlace(resolved, place.viewport);
      setSearchInput("");
      setSuggestions([]);
      // Reset session token after successful fetchFields
      sessionTokenRef.current = null;
    } catch (err) {
      const isQuota = notifyMapsQuotaIfNeeded(err);
      setSearchNotice(
        isQuota
          ? "تم الوصول إلى الحد اليومي لطلبات Places API."
          : "تعذر جلب تفاصيل المكان المختار."
      );
    }
  };

  const handleNearbyMedicalSearch = async (queryText: string, label: string) => {
    if (!placesLib || !map) return;
    setNearbyBusy(label);
    setSearchNotice(null);
    try {
      const bounds = map.getBounds();
      const center = map.getCenter();
      const request: google.maps.places.SearchByTextRequest = {
        textQuery: queryText,
        fields: [
          "id",
          "displayName",
          "formattedAddress",
          "location",
          "rating",
          "nationalPhoneNumber",
          "googleMapsURI",
        ],
        maxResultCount: 10,
        ...(bounds
          ? { locationBias: bounds }
          : center
            ? { locationBias: { center: { lat: center.lat(), lng: center.lng() }, radius: 12000 } }
            : {}),
      };
      const res = await placesLib.Place.searchByText(request);
      const found: ResolvedMapPlace[] = [];
      for (const p of res?.places || []) {
        const loc = latLngToLiteral(p.location);
        if (loc && p.id) {
          found.push({
            placeId: p.id,
            name: p.displayName || label,
            formattedAddress: p.formattedAddress || "",
            location: loc,
            rating: typeof p.rating === "number" ? p.rating : null,
            phone: p.nationalPhoneNumber || null,
            googleMapsURI: p.googleMapsURI || null,
          });
        }
      }
      if (found.length === 0) {
        setSearchNotice(`لم يتم العثور على نتائج لـ "${label}" ضمن نطاق الخريطة الحالي.`);
      } else {
        setLivePlaces(found);
        setSelectedPlace(found[0]);
        map.panTo(found[0].location);
        setSearchNotice(`تم العثور على ${found.length} موقعاً حياً لـ "${label}".`);
      }
    } catch (err) {
      const isQuota = notifyMapsQuotaIfNeeded(err);
      setSearchNotice(
        isQuota
          ? "تم بلوغ الحد اليومي لخدمة البحث في Google Places."
          : "تعذر تنفيذ البحث الجغرافي حالياً."
      );
    } finally {
      setNearbyBusy(null);
    }
  };

  const handleLocateMe = () => {
    if (!navigator.geolocation || !map) {
      setSearchNotice("متصفحك لا يدعم تحديد الموقع الجغرافي.");
      return;
    }
    setLocatingUser(true);
    setSearchNotice(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocatingUser(false);
        const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        map.panTo(coords);
        map.setZoom(14);
        setSearchNotice("تم توجيه الخريطة إلى موقعك الحالي.");
      },
      () => {
        setLocatingUser(false);
        setSearchNotice("لم يتم منح إذن الموقع الجغرافي أو تعذر قراءته.");
      },
      { enableHighAccuracy: false, timeout: 8000 }
    );
  };

  const handleResolveSavedSite = async (site: LabSiteRecord) => {
    if (!placesLib) {
      setSearchNotice("مكتبة Google Places لا تزال قيد التحميل.");
      return;
    }
    setSearchNotice(null);
    try {
      const place = new placesLib.Place({ id: site.googlePlaceId });
      await place.fetchFields({
        fields: [
          "id",
          "displayName",
          "formattedAddress",
          "location",
          "viewport",
          "nationalPhoneNumber",
          "rating",
          "googleMapsURI",
        ],
      });
      const loc = latLngToLiteral(place.location);
      if (!loc) {
        setSearchNotice("تعذر تحديد موقع هذا المعرف على الخريطة.");
        return;
      }
      upsertAndFocusPlace(
        {
          placeId: site.googlePlaceId,
          name: `${site.label} (${place.displayName || SITE_TYPE_LABELS[site.siteType]})`,
          formattedAddress: place.formattedAddress || "",
          location: loc,
          rating: typeof place.rating === "number" ? place.rating : null,
          phone: place.nationalPhoneNumber || null,
          googleMapsURI: place.googleMapsURI || null,
        },
        place.viewport
      );
    } catch (err) {
      const isQuota = notifyMapsQuotaIfNeeded(err);
      setSearchNotice(
        isQuota
          ? "تم بلوغ الحد اليومي لخدمة Google Places."
          : "تعذر استرداد موقع هذا المعرف من خرائط Google."
      );
    }
  };

  const handlePrefillSiteForm = (place: ResolvedMapPlace) => {
    setSiteLabel(place.name.slice(0, BLUEPRINT_LIMITS.SITE_LABEL_MAX));
    setSitePlaceId(place.placeId);
    setSiteFormError(null);
    setSiteFormSuccess(null);
  };

  const handleSaveSiteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSiteFormError(null);
    setSiteFormSuccess(null);

    const validated = validateLabSiteInput({
      label: siteLabel,
      siteType,
      googlePlaceId: sitePlaceId,
      courierPriority: sitePriority,
      notes: siteNotes,
      status: "active",
    });

    if (!validated.ok) {
      setSiteFormError(validated.error || "يرجى التحقق من الحقول المطلوبة.");
      return;
    }

    if (!firebaseUser) {
      setSiteFormError("يرجى تسجيل الدخول بحساب Google أولاً لحفظ الموقع في Cloud Firestore.");
      return;
    }

    setSavingSite(true);
    try {
      await createLabSite(firebaseUser.uid, validated.value!);
      setSiteLabel("");
      setSitePlaceId("");
      setSiteNotes("");
      setSiteFormSuccess("تم حفظ الموقع في Cloud Firestore بنجاح.");
    } catch (err) {
      setSiteFormError(
        err instanceof Error ? err.message : "تعذر حفظ الموقع في قاعدة البيانات السحابية."
      );
    } finally {
      setSavingSite(false);
    }
  };

  const handleConfirmDeleteSite = async () => {
    if (!pendingDeleteSite) return;
    setDeletingSite(true);
    try {
      await deleteLabSite(pendingDeleteSite.id);
      setPendingDeleteSite(null);
    } catch (err) {
      setSiteFormError(err instanceof Error ? err.message : "تعذر حذف الموقع.");
    } finally {
      setDeletingSite(false);
    }
  };

  const apiFailed =
    apiStatus === APILoadingStatus.FAILED || apiStatus === APILoadingStatus.AUTH_FAILURE;

  return (
    <div dir="rtl" className="theme-adaptive-workspace max-w-7xl mx-auto w-full px-4 sm:px-6 py-6 pb-20 space-y-6">
      {/* Top Workspace Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-slate-200 pb-5">
        <div className="space-y-1">
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
            خريطة الشبكة المخبرية ونقل العينات
          </h1>
          <p className="text-sm text-slate-600">
            البحث الحي عن المستشفيات والمختبرات عبر Google Places (New)، حساب مسارات مندوبي العينات عبر Routes API، ومزامنة نقاط السحب في Cloud Firestore.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={handleLocateMe}
            disabled={locatingUser}
            className="inline-flex items-center gap-2 h-10 px-4 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 cursor-pointer whitespace-nowrap"
          >
            {locatingUser ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Compass className="w-4 h-4 text-sky-600" aria-hidden="true" />
            )}
            <span>تحديد موقعي الحالي</span>
          </button>

          {!firebaseUser ? (
            <GoogleSignInButton onClick={onGoogleSignIn} loading={signingIn} />
          ) : (
            <div className="text-xs text-slate-600 bg-white border border-slate-200 rounded-lg px-3 py-2">
              متصل بالسحابة: <strong className="text-slate-900">{firebaseUser.email}</strong>
            </div>
          )}
        </div>
      </div>

      {/* Live Search & Nearby Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <label htmlFor="gmp-place-search" className="sr-only">
              ابحث عن مستشفى أو مختبر أو مركز طبي
            </label>
            <Search
              className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              id="gmp-place-search"
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="ابحث عن مستشفى، مختبر مرجعي، أو نقطة سحب عبر Google Places..."
              className="w-full h-10 pr-10 pl-4 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
            {searchingAutocomplete && (
              <Loader2
                className="w-4 h-4 text-sky-600 animate-spin absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
            )}

            {suggestions.length > 0 && (
              <ul
                role="listbox"
                aria-label="اقتراحات المواقع"
                className="absolute z-30 mt-1 w-full bg-white border border-slate-200 rounded-lg shadow-lg max-h-64 overflow-y-auto divide-y divide-slate-100"
              >
                {suggestions.map((s, idx) => (
                  <li key={s.placePrediction?.placeId || idx}>
                    <button
                      type="button"
                      onClick={() => void handleSelectSuggestion(s)}
                      className="w-full text-right px-3.5 py-2.5 text-sm text-slate-800 hover:bg-sky-50 flex items-center gap-2 cursor-pointer"
                    >
                      <MapPin className="w-4 h-4 text-sky-600 shrink-0" aria-hidden="true" />
                      <span className="truncate">{s.placePrediction?.text.text}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {[
              { label: "المستشفيات القريبة", query: "hospital" },
              { label: "المختبرات الطبية", query: "medical laboratory" },
              { label: "المراكز الصحية", query: "medical clinic" },
            ].map((item) => (
              <button
                key={item.query}
                type="button"
                disabled={Boolean(nearbyBusy) || !placesLib}
                onClick={() => void handleNearbyMedicalSearch(item.query, item.label)}
                className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-sky-50 hover:border-sky-300 text-xs font-semibold text-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                {nearbyBusy === item.label ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-600" aria-hidden="true" />
                ) : (
                  <Building2 className="w-3.5 h-3.5 text-sky-700" aria-hidden="true" />
                )}
                <span>{item.label}</span>
              </button>
            ))}
          </div>
        </div>

        {searchNotice && (
          <p role="status" className="text-xs text-slate-600">
            {searchNotice}
          </p>
        )}
      </div>

      {/* Main 2-Column Map + Courier / Cloud Sites Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left/Main Column: Interactive Google Map (explicit height per CF2) */}
        <div className="lg:col-span-8 space-y-4">
          <div
            data-testid="lab-google-map-container"
            className="w-full h-[520px] lg:h-[600px] rounded-xl overflow-hidden border border-slate-200 bg-slate-100 relative"
          >
            {apiFailed ? (
              <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center space-y-2">
                <AlertTriangle className="w-8 h-8 text-amber-600" aria-hidden="true" />
                <p className="text-sm font-bold text-slate-900">
                  تعذر تحميل خريطة Google Maps حالياً
                </p>
                <p className="text-xs text-slate-600 max-w-md">
                  تحقق من اتصال الإنترنت أو من صلاحية مفتاح Google Maps Platform وإعادة تحميل الصفحة.
                </p>
              </div>
            ) : (
              <GoogleMap
                mapId="DEMO_MAP_ID"
                defaultCenter={DEFAULT_CENTER}
                defaultZoom={12}
                gestureHandling="greedy"
                internalUsageAttributionIds={["gmp_mcp_codeassist_v1_aistudio"]}
                className="w-full h-full"
              >
                {livePlaces.map((place) => {
                  const isOrigin = routeOrigin?.placeId === place.placeId;
                  const isDest = routeDestination?.placeId === place.placeId;
                  const pinBg = isOrigin ? "#16a34a" : isDest ? "#dc2626" : "#0284c7";
                  const pinBorder = isOrigin ? "#14532d" : isDest ? "#7f1d1d" : "#0c4a6e";
                  return (
                    <PlaceMarkerWithInfo
                      key={place.placeId}
                      place={place}
                      isSelected={selectedPlace?.placeId === place.placeId}
                      pinBg={pinBg}
                      pinBorder={pinBorder}
                      onSelect={setSelectedPlace}
                      onCloseInfo={() => setSelectedPlace(null)}
                      onSetOrigin={setRouteOrigin}
                      onSetDestination={setRouteDestination}
                      onQuickSave={handlePrefillSiteForm}
                    />
                  );
                })}

                <CourierRouteOverlay
                  origin={routeOrigin}
                  destination={routeDestination}
                  travelMode={travelMode}
                  onSummaryChange={setRouteSummary}
                  onRouteError={setRouteError}
                  onLoadingChange={setRouteLoading}
                />
              </GoogleMap>
            )}
          </div>

          {/* Specimen Courier Route Summary Bar */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <RouteIcon className="w-4 h-4 text-sky-700" aria-hidden="true" />
                <h2 className="text-sm font-bold text-slate-900">
                  مخطط مسار نقل العينات (Routes API)
                </h2>
              </div>

              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                {(["DRIVING", "TWO_WHEELER", "WALKING"] as TravelModeOption[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setTravelMode(mode)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      travelMode === mode
                        ? "bg-white text-slate-900 shadow-sm"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {TRAVEL_MODE_LABELS[mode]}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-slate-500">نقطة الانطلاق</div>
                  <div className="font-semibold text-slate-900 truncate">
                    {routeOrigin ? routeOrigin.name : "اختر موقعاً من الخريطة وحدده كنقطة انطلاق"}
                  </div>
                </div>
                {routeOrigin && (
                  <button
                    type="button"
                    aria-label="مسح نقطة الانطلاق"
                    onClick={() => setRouteOrigin(null)}
                    className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                )}
              </div>

              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-slate-500">وجهة تسليم العينة</div>
                  <div className="font-semibold text-slate-900 truncate">
                    {routeDestination ? routeDestination.name : "اختر موقعاً آخر وحدده كوجهة عينة"}
                  </div>
                </div>
                {routeDestination && (
                  <button
                    type="button"
                    aria-label="مسح وجهة العينة"
                    onClick={() => setRouteDestination(null)}
                    className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>

            {routeLoading && (
              <div className="flex items-center gap-2 text-xs text-sky-700">
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                <span>جاري حساب المسار الفعلي وزمن الوصول...</span>
              </div>
            )}

            {routeError && (
              <div role="alert" className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {routeError}
              </div>
            )}

            {routeSummary && (
              <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700 pt-1 border-t border-slate-100">
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
                  <Navigation className="w-3.5 h-3.5 text-sky-600" aria-hidden="true" />
                  <span>المسافة: </span>
                  <span className="tabular-nums">{formatRouteDistance(routeSummary.distanceMeters)}</span>
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-slate-900">
                  الزمن التقديري:{" "}
                  <span className="tabular-nums">{formatRouteDuration(routeSummary.durationMillis)}</span>
                </span>
                <span aria-hidden="true">·</span>
                <span className="text-slate-500">{TRAVEL_MODE_LABELS[routeSummary.travelMode]}</span>
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Cloud Firestore Saved Collection Sites */}
        <div className="lg:col-span-4 space-y-5">
          {/* Form: Save Google Place ID to Cloud Firestore */}
          <form
            onSubmit={handleSaveSiteSubmit}
            className="bg-white border border-slate-200 rounded-xl p-4 space-y-3"
          >
            <div className="space-y-0.5">
              <h2 className="text-sm font-bold text-slate-900">
                حفظ نقطة سحب أو مختبر مرجعي (Cloud Firestore)
              </h2>
              <p className="text-xs text-slate-500">
                اختر مكاناً من الخريطة واضغط "حفظ في السحابة" لربطه بمعرّف Google Place ID (دون تخزين بيانات مرضى).
              </p>
            </div>

            <div className="space-y-1">
              <label htmlFor="site-label-input" className="block text-xs font-semibold text-slate-700">
                اسم النقطة التشغيلي
              </label>
              <input
                id="site-label-input"
                type="text"
                maxLength={BLUEPRINT_LIMITS.SITE_LABEL_MAX}
                value={siteLabel}
                onChange={(e) => setSiteLabel(e.target.value)}
                placeholder="مثال: نقطة سحب عيادات شمال أبها"
                className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label htmlFor="site-type-select" className="block text-xs font-semibold text-slate-700">
                  التصنيف
                </label>
                <select
                  id="site-type-select"
                  value={siteType}
                  onChange={(e) => setSiteType(e.target.value as LabSiteType)}
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-300 text-xs text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                >
                  {Object.entries(SITE_TYPE_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label htmlFor="site-priority-select" className="block text-xs font-semibold text-slate-700">
                  أولوية النقل
                </label>
                <select
                  id="site-priority-select"
                  value={sitePriority}
                  onChange={(e) => setSitePriority(e.target.value as CourierPriority)}
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-300 text-xs text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                >
                  <option value="stat">عاجل (STAT)</option>
                  <option value="routine">اعتيادي (Routine)</option>
                </select>
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor="site-place-id-input" className="block text-xs font-semibold text-slate-700">
                معرّف Google Place ID
              </label>
              <input
                id="site-place-id-input"
                type="text"
                dir="ltr"
                value={sitePlaceId}
                onChange={(e) => setSitePlaceId(e.target.value)}
                placeholder="ChIJ..."
                className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="site-notes-input" className="block text-xs font-semibold text-slate-700">
                تعليمات المندوب (اختياري)
              </label>
              <textarea
                id="site-notes-input"
                rows={2}
                maxLength={BLUEPRINT_LIMITS.SITE_NOTES_MAX}
                value={siteNotes}
                onChange={(e) => setSiteNotes(e.target.value)}
                placeholder="مثال: بوابة الطوارئ، حقيبة تبريد 2-8 مئوية"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            {siteFormError && (
              <p role="alert" className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {siteFormError}
              </p>
            )}
            {siteFormSuccess && (
              <p role="status" className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{siteFormSuccess}</span>
              </p>
            )}

            <button
              type="submit"
              disabled={savingSite}
              className="w-full h-10 inline-flex items-center justify-center gap-2 rounded-lg bg-sky-700 hover:bg-sky-800 text-white text-xs font-bold transition-colors disabled:opacity-60 cursor-pointer"
            >
              {savingSite ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <Plus className="w-4 h-4" aria-hidden="true" />
              )}
              <span>حفظ الموقع في السحابة</span>
            </button>
          </form>

          {/* List: Saved Sites synced in real time from Firestore */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">
                المواقع المحفوظة في Firestore
              </h2>
              <span className="text-xs text-slate-500 tabular-nums">{savedSites.length}</span>
            </div>

            {onRefreshSitesError && (
              <p role="alert" className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {onRefreshSitesError}
              </p>
            )}

            {!firebaseUser ? (
              <div className="text-xs text-slate-600 space-y-3 py-2">
                <p>سجّل الدخول بحساب Google لمزامنة نقاط سحب العينات المحفوظة عبر Cloud Firestore.</p>
                <GoogleSignInButton onClick={onGoogleSignIn} loading={signingIn} />
              </div>
            ) : sitesLoading ? (
              <div className="flex items-center gap-2 text-xs text-slate-500 py-4">
                <Loader2 className="w-4 h-4 animate-spin text-sky-600" aria-hidden="true" />
                <span>جاري مزامنة المواقع السحابية...</span>
              </div>
            ) : savedSites.length === 0 ? (
              <p className="text-xs text-slate-500 py-3 leading-relaxed">
                لا توجد مواقع محفوظة بعد. ابحث عن أي مستشفى أو مختبر على الخريطة أعلاه ثم اضغط "حفظ في السحابة".
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
                {savedSites.map((site) => (
                  <li key={site.id} className="py-2.5 flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => void handleResolveSavedSite(site)}
                      className="text-right flex-1 min-w-0 hover:text-sky-700 cursor-pointer"
                    >
                      <div className="text-xs font-bold text-slate-900 truncate">{site.label}</div>
                      <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-1.5 mt-0.5">
                        <span>{SITE_TYPE_LABELS[site.siteType]}</span>
                        <span aria-hidden="true">·</span>
                        <span>{site.courierPriority === "stat" ? "عاجل STAT" : "اعتيادي"}</span>
                        <span aria-hidden="true">·</span>
                        <span className={site.status === "active" ? "text-emerald-700" : "text-slate-400"}>
                          {site.status === "active" ? "نشط" : "متوقف"}
                        </span>
                      </div>
                      {site.notes && (
                        <p className="text-[11px] text-slate-600 mt-1 line-clamp-2">{site.notes}</p>
                      )}
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          void toggleLabSiteStatus(
                            site.id,
                            site.status === "active" ? "inactive" : "active"
                          )
                        }
                        className="px-2 py-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded cursor-pointer"
                      >
                        {site.status === "active" ? "إيقاف" : "تفعيل"}
                      </button>
                      <button
                        type="button"
                        aria-label={`حذف الموقع ${site.label}`}
                        onClick={() => setPendingDeleteSite(site)}
                        className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>

      {/* Explicit Delete Confirmation Modal */}
      {pendingDeleteSite && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-delete-site-title"
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-5 space-y-4">
            <h3 id="confirm-delete-site-title" className="text-base font-bold text-slate-900">
              تأكيد حذف الموقع من السحابة
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              هل أنت متأكد من حذف الموقع <strong>{pendingDeleteSite.label}</strong> نهائياً من قاعدة بيانات Cloud Firestore؟
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingDeleteSite(null)}
                disabled={deletingSite}
                className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDeleteSite()}
                disabled={deletingSite}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
              >
                {deletingSite ? "جاري الحذف..." : "تأكيد الحذف"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function LabNetworkMapWorkspace() {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(firebaseAuth.currentUser);
  const [signingIn, setSigningIn] = useState(false);
  const [savedSites, setSavedSites] = useState<LabSiteRecord[]>([]);
  const [sitesLoading, setSitesLoading] = useState(false);
  const [sitesError, setSitesError] = useState<string | null>(null);

  useEffect(() => {
    const unsub = initGoogleDriveAuth(
      (user) => setFirebaseUser(user),
      () => setFirebaseUser(firebaseAuth.currentUser)
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!firebaseUser) {
      setSavedSites([]);
      setSitesLoading(false);
      return;
    }
    setSitesLoading(true);
    setSitesError(null);
    const unsub = subscribeLabSites(
      firebaseUser.uid,
      (sites) => {
        setSavedSites(sites);
        setSitesLoading(false);
      },
      (err) => {
        setSitesLoading(false);
        setSitesError(err.message);
      }
    );
    return () => unsub();
  }, [firebaseUser]);

  const handleGoogleSignIn = useCallback(async () => {
    setSigningIn(true);
    try {
      const res = await signInWithGoogleDrive();
      setFirebaseUser(res.user);
      void ensureUserProfile(res.user).catch(() => {});
    } catch {
      // Handled in UI if popup closed
    } finally {
      setSigningIn(false);
    }
  }, []);

  const connectionSummary = useMemo(() => getDriveConnectionInfo(), [firebaseUser]);
  void connectionSummary;

  if (!MAPS_API_KEY) {
    return (
      <div dir="rtl" className="max-w-3xl mx-auto p-6">
        <div className="bg-white border border-amber-200 rounded-xl p-6 space-y-3">
          <div className="flex items-center gap-2 text-amber-800">
            <AlertTriangle className="w-5 h-5" aria-hidden="true" />
            <h1 className="text-base font-bold">مفتاح Google Maps غير متاح في بيئة التشغيل الحالية</h1>
          </div>
          <p className="text-sm text-slate-600 leading-relaxed">
            يرجى التأكد من تفعيل مفتاح Google Maps Platform عبر إعدادات البيئة (<bdi dir="ltr" className="font-mono">VITE_GOOGLE_MAPS_API_KEY</bdi>) ثم إعادة تشغيل التطبيق.
          </p>
        </div>
      </div>
    );
  }

  return (
    <FirestoreErrorBoundary sectionLabel="خريطة الشبكة المخبرية">
      <APIProvider
        apiKey={MAPS_API_KEY}
        language="ar"
        region="SA"
        libraries={["marker", "places", "routes"]}
      >
        <InteractiveMapContent
          firebaseUser={firebaseUser}
          signingIn={signingIn}
          onGoogleSignIn={handleGoogleSignIn}
          savedSites={savedSites}
          sitesLoading={sitesLoading}
          onRefreshSitesError={sitesError}
        />
      </APIProvider>
    </FirestoreErrorBoundary>
  );
}
