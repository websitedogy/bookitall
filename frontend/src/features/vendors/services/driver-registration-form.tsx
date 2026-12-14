"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, ImagePlus, MapPin, ShieldCheck, X } from "lucide-react";
import { useAuth } from "@/features/auth/store";
import { ApiError, authFetch } from "@/shared/lib/api";
import { cn } from "@/shared/lib/cn";
import { detectExactVendorLocation, geocodeVendorAddress } from "./detect-exact-location";
import { FormBackButton } from "./form-back-button";
import { useDraftFile, useDraftState } from "./use-vendor-form-draft";
import { WizardFooter, WizardStepBar } from "./wizard-step-bar";

const inputClass =
  "mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-[#f8fafc] px-3.5 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-[var(--primary)] focus:bg-white focus:ring-2 focus:ring-[var(--primary-soft)]";

const STEPS = [
  { id: 1, label: "Driver Profile" },
  { id: 2, label: "Tariff & Documents" },
] as const;

const EXPERIENCE_OPTIONS = ["1-2 years", "2-5 years", "5-10 years", "10+ years"];
const VEHICLE_TYPE_OPTIONS = ["Hatchback", "Sedan", "SUV", "Innova / MPV", "Luxury"];
const TRANSMISSION_OPTIONS = ["Manual & Automatic", "Manual", "Automatic"];
const TRIP_TYPES = ["Local & Outstation", "Local Hourly", "Outstation", "Airport & Valet"];
const PRICE_UNITS = [
  { value: "PER_HOUR", label: "Per Hour" },
  { value: "PER_DAY", label: "Per Day" },
  { value: "PER_SHIFT", label: "Per 12h Shift" },
  { value: "PER_TRIP", label: "Per Trip" },
];

export function DriverRegistrationForm() {
  const router = useRouter();
  const user = useAuth((s) => s.user);
  const token = useAuth((s) => s.accessToken);
  const formId = "drivers";

  const [step, setStep] = useDraftState(formId, "step", 1);
  const [driverName, setDriverName] = useDraftState(formId, "driverName", "");
  const [mobileNumber, setMobileNumber] = useDraftState(formId, "mobileNumber", "");
  const [experienceYears, setExperienceYears] = useDraftState(formId, "experienceYears", "2-5 years");
  const [selectedVehicles, setSelectedVehicles] = useDraftState<string[]>(formId, "selectedVehicles", ["Hatchback", "Sedan"]);
  const [transmission, setTransmission] = useDraftState(formId, "transmission", "Manual & Automatic");
  const [serviceType, setServiceType] = useDraftState(formId, "serviceType", "Local & Outstation");
  const [languages, setLanguages] = useDraftState(formId, "languages", "Telugu, Hindi, English");
  const [description, setDescription] = useDraftState(formId, "description", "");

  const [locationLabel, setLocationLabel] = useDraftState(formId, "locationLabel", "");
  const [lat, setLat] = useDraftState<number | null>(formId, "lat", null);
  const [lng, setLng] = useDraftState<number | null>(formId, "lng", null);
  const [price, setPrice] = useDraftState(formId, "price", "");
  const [priceUnit, setPriceUnit] = useDraftState(formId, "priceUnit", "PER_HOUR");
  const [drivingLicenceNumber, setDrivingLicenceNumber] = useDraftState(formId, "drivingLicenceNumber", "");
  const [photo, setPhoto] = useDraftFile(formId, "photo");
  const [licenceFile, setLicenceFile] = useDraftFile(formId, "licenceFile");

  const [locating, setLocating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [savedName, setSavedName] = useState("");

  useEffect(() => {
    if (!user) return;
    setDriverName((current) => current || user.fullName || "");
    setMobileNumber((current) => current || (user.phone || "").replace(/\D/g, "").slice(-10));
  }, [setDriverName, setMobileNumber, user]);

  if (!user || !token) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Sign in to register as a Driver</h1>
        <p className="mt-2 text-sm text-slate-500">Create your driver profile, set your tariff, and get booking alerts.</p>
        <Link
          href="/login?next=%2Fvendors%2Fservices%2Fdrivers"
          className="mt-6 inline-flex h-11 items-center justify-center rounded-full bg-[var(--primary)] px-6 text-sm font-semibold text-white"
        >
          Sign in to continue
        </Link>
      </div>
    );
  }

  function toggleVehicle(kind: string) {
    setSelectedVehicles(
      selectedVehicles.includes(kind)
        ? selectedVehicles.filter((item) => item !== kind)
        : [...selectedVehicles, kind],
    );
  }

  async function detectLocation() {
    setError("");
    setLocating(true);
    try {
      const found = await detectExactVendorLocation();
      setLat(found.lat);
      setLng(found.lng);
      setLocationLabel(found.label);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not detect current location.");
    } finally {
      setLocating(false);
    }
  }

  function validateStep(current: number) {
    if (current === 1) {
      if (!driverName.trim()) return "Enter your full name.";
      if (mobileNumber.replace(/\D/g, "").length < 10) return "Enter a valid 10-digit mobile number.";
      if (!selectedVehicles.length) return "Select at least one vehicle type you can drive.";
      return "";
    }
    if (!locationLabel.trim()) return "Enter your base area / city or tap Use GPS.";
    if (!price.trim() || Number(price) <= 0) return "Enter a valid starting tariff amount.";
    if (!drivingLicenceNumber.trim()) return "Enter your driving licence number.";
    return "";
  }

  function handleNext() {
    const issue = validateStep(step);
    if (issue) {
      setError(issue);
      return;
    }
    setError("");
    setStep(step + 1);
  }

  async function handleSubmit() {
    const issue = validateStep(1) || validateStep(2);
    if (issue) {
      setError(issue);
      return;
    }
    setError("");
    setSaving(true);
    try {
      let nextLat = lat;
      let nextLng = lng;
      if (nextLat == null || nextLng == null) {
        const pin = await geocodeVendorAddress(locationLabel.trim());
        if (pin) {
          nextLat = pin.lat;
          nextLng = pin.lng;
        }
      }

      const body = new FormData();
      body.append("driverName", driverName.trim());
      body.append("mobileNumber", mobileNumber.replace(/\D/g, "").slice(-10));
      body.append("experienceYears", experienceYears);
      body.append("vehicleTypes", selectedVehicles.join(", "));
      body.append("transmission", transmission);
      body.append("serviceType", serviceType);
      if (languages.trim()) body.append("languages", languages.trim());
      if (description.trim()) body.append("description", description.trim());
      body.append("location", locationLabel.trim());
      if (nextLat != null && nextLng != null) {
        body.append("latitude", String(nextLat));
        body.append("longitude", String(nextLng));
      }
      body.append("price", price.trim());
      body.append("priceUnit", priceUnit);
      body.append("drivingLicenceNumber", drivingLicenceNumber.trim().toUpperCase());
      if (photo) body.append("photos", photo);
      if (licenceFile) body.append("license", licenceFile);

      const res = await authFetch("/vendor-listings/drivers", { method: "POST", token, body });
      const json = (await res.json().catch(() => ({}))) as { message?: string | string[]; data?: { title?: string } };
      if (!res.ok) {
        const text = Array.isArray(json.message) ? json.message.join(", ") : json.message ?? "Could not save driver profile";
        throw new ApiError(text, res.status);
      }
      setSavedName(json.data?.title || driverName.trim());
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        router.push("/login?next=/vendors/services/drivers");
        return;
      }
      setError(err instanceof Error ? err.message : "Could not save driver profile");
    } finally {
      setSaving(false);
    }
  }

  if (savedName) {
    return (
      <div className="mx-auto max-w-xl px-4 py-10">
        <div className="rounded-3xl bg-white p-6 text-center ring-1 ring-[var(--border)]">
          <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" />
          <h1 className="mt-3 text-xl font-bold text-slate-900">Submitted for admin verification</h1>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            <span className="font-semibold text-slate-900">{savedName}</span> is queued for admin approval. Once approved, customers can view your profile, rating, reviews, and tariff. Your phone number stays private until you accept a booking.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link href="/vendors" className="inline-flex h-11 items-center rounded-full bg-[var(--primary)] px-5 text-sm font-semibold text-white">
              Go to Vendor Hub
            </Link>
            <Link href="/vendors/services" className="inline-flex h-11 items-center rounded-full px-5 text-sm font-semibold text-slate-700 ring-1 ring-[var(--border)]">
              Back to services
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl bg-white pb-10 md:py-6">
      <header className="flex h-12 items-center gap-2.5 border-b border-[var(--border)] pl-12 pr-4 md:h-auto md:border-0 md:px-0">
        <FormBackButton fallback="/vendors/services" />
        <div>
          <h1 className="text-[17px] font-semibold tracking-tight text-slate-900 md:text-2xl">Register as a Driver</h1>
          <p className="hidden text-xs text-slate-500 md:block">Get hired by customers for their personal cars</p>
        </div>
      </header>

      <WizardStepBar steps={STEPS} step={step} onSelect={(next) => next <= step && setStep(next)} />

      <div className="space-y-4 px-4 pt-2 md:px-0">
        <div className="flex items-start gap-2.5 rounded-2xl bg-sky-50 px-3.5 py-2.5 text-xs leading-5 text-sky-900 ring-1 ring-sky-200">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-sky-700" />
          <span>Your mobile number stays hidden on public listings and is shared with the customer only after you accept their booking.</span>
        </div>

        {step === 1 ? (
          <div className="space-y-4">
            <label className="block">
              <span className="text-xs font-semibold text-slate-700">Full name *</span>
              <input value={driverName} onChange={(e) => setDriverName(e.target.value)} placeholder="Ravi Kumar" className={inputClass} />
            </label>

            <label className="block">
              <span className="text-xs font-semibold text-slate-700">Mobile number *</span>
              <input
                type="tel"
                inputMode="numeric"
                value={mobileNumber}
                onChange={(e) => setMobileNumber(e.target.value.replace(/\D/g, "").slice(0, 10))}
                placeholder="10-digit mobile"
                className={inputClass}
              />
            </label>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="text-xs font-semibold text-slate-700">Driving experience *</span>
                <select value={experienceYears} onChange={(e) => setExperienceYears(e.target.value)} className={inputClass}>
                  {EXPERIENCE_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="text-xs font-semibold text-slate-700">Transmission *</span>
                <select value={transmission} onChange={(e) => setTransmission(e.target.value)} className={inputClass}>
                  {TRANSMISSION_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                </select>
              </label>
            </div>

            <div>
              <span className="text-xs font-semibold text-slate-700">Cars you can drive *</span>
              <div className="mt-2 flex flex-wrap gap-2">
                {VEHICLE_TYPE_OPTIONS.map((item) => {
                  const active = selectedVehicles.includes(item);
                  return (
                    <button
                      key={item}
                      type="button"
                      onClick={() => toggleVehicle(item)}
                      className={cn(
                        "rounded-full px-3.5 py-1.5 text-xs font-semibold ring-1 transition",
                        active ? "bg-[var(--primary)] text-white ring-[var(--primary)]" : "bg-[#f8fafc] text-slate-700 ring-slate-200",
                      )}
                    >
                      {item}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="text-xs font-semibold text-slate-700">Trip preference *</span>
                <select value={serviceType} onChange={(e) => setServiceType(e.target.value)} className={inputClass}>
                  {TRIP_TYPES.map((opt) => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="text-xs font-semibold text-slate-700">Languages known</span>
                <input value={languages} onChange={(e) => setLanguages(e.target.value)} placeholder="Telugu, Hindi, English" className={inputClass} />
              </label>
            </div>

            <label className="block">
              <span className="text-xs font-semibold text-slate-700">Short bio & highlights</span>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Highway experience, polite driving, familiar with automatic luxury cars..."
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-[#f8fafc] p-3 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-[var(--primary)] focus:bg-white"
              />
            </label>
          </div>
        ) : (
          <div className="space-y-4">
            <div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700">Base area / city *</span>
                <button
                  type="button"
                  onClick={detectLocation}
                  disabled={locating}
                  className="inline-flex items-center gap-1 rounded-full bg-[var(--primary-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--primary)]"
                >
                  <MapPin className="h-3.5 w-3.5" />
                  {locating ? "Locating…" : "Use GPS"}
                </button>
              </div>
              <input
                value={locationLabel}
                onChange={(e) => setLocationLabel(e.target.value)}
                placeholder="Madhapur, Hyderabad, Telangana"
                className={inputClass}
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="text-xs font-semibold text-slate-700">Tariff (₹) *</span>
                <input
                  type="number"
                  min={1}
                  inputMode="numeric"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  placeholder="250"
                  className={inputClass}
                />
              </label>

              <label className="block">
                <span className="text-xs font-semibold text-slate-700">Billing unit *</span>
                <select value={priceUnit} onChange={(e) => setPriceUnit(e.target.value)} className={inputClass}>
                  {PRICE_UNITS.map((u) => (
                    <option key={u.value} value={u.value}>{u.label}</option>
                  ))}
                </select>
              </label>
            </div>

            <label className="block">
              <span className="text-xs font-semibold text-slate-700">Driving licence number *</span>
              <input
                value={drivingLicenceNumber}
                onChange={(e) => setDrivingLicenceNumber(e.target.value.toUpperCase())}
                placeholder="TS09 20190012345"
                className={inputClass}
              />
            </label>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-dashed border-slate-300 bg-[#f8fafc] p-3">
                <p className="text-xs font-semibold text-slate-700">Driver profile photo</p>
                {photo ? (
                  <div className="mt-2 flex items-center justify-between gap-2 text-xs text-slate-700">
                    <span className="truncate">{photo.name}</span>
                    <button type="button" onClick={() => setPhoto(null)} aria-label="Remove photo">
                      <X className="h-4 w-4 text-slate-500" />
                    </button>
                  </div>
                ) : (
                  <label className="mt-2 inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-[var(--primary)] ring-1 ring-slate-200">
                    <ImagePlus className="h-3.5 w-3.5" />
                    Upload photo
                    <input type="file" accept="image/*" className="sr-only" onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} />
                  </label>
                )}
              </div>

              <div className="rounded-2xl border border-dashed border-slate-300 bg-[#f8fafc] p-3">
                <p className="text-xs font-semibold text-slate-700">Driving licence copy (for Admin)</p>
                {licenceFile ? (
                  <div className="mt-2 flex items-center justify-between gap-2 text-xs text-slate-700">
                    <span className="truncate">{licenceFile.name}</span>
                    <button type="button" onClick={() => setLicenceFile(null)} aria-label="Remove licence">
                      <X className="h-4 w-4 text-slate-500" />
                    </button>
                  </div>
                ) : (
                  <label className="mt-2 inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-[var(--primary)] ring-1 ring-slate-200">
                    <ImagePlus className="h-3.5 w-3.5" />
                    Upload licence
                    <input type="file" accept="image/*,.pdf" className="sr-only" onChange={(e) => setLicenceFile(e.target.files?.[0] ?? null)} />
                  </label>
                )}
              </div>
            </div>
          </div>
        )}

        {error ? <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">{error}</p> : null}
      </div>

      <WizardFooter
        step={step}
        lastStep={STEPS.length}
        saving={saving}
        onBack={() => {
          setError("");
          setStep(Math.max(1, step - 1));
        }}
        onNext={handleNext}
        onSubmit={handleSubmit}
      />
    </div>
  );
}
