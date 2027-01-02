"use client";

import { useState } from "react";
import { Pencil, Plus, Star, Trash2, UserRound } from "lucide-react";
import { useAuth } from "@/features/auth/store";
import { ApiError } from "@/shared/lib/api";
import { writeSavedLocation } from "@/shared/lib/geo";
import {
  removeUserAddress,
  savedAddressDisplayLabel,
  savedAddressFullLine,
  saveUserAddress,
  toSavedLocationFromAddress,
  type SavedAddress,
  type SavedAddressLabel,
} from "@/shared/lib/saved-addresses";
import { AddressFormModal } from "./address-form-modal";
import { AddressLabelIcon } from "./address-label-icon";
import { useSavedAddresses } from "./use-saved-addresses";

export function SavedAddressesSection() {
  const token = useAuth((s) => s.accessToken);
  const addresses = useSavedAddresses();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<SavedAddress | null>(null);
  const [defaultLabel, setDefaultLabel] = useState<SavedAddressLabel>("HOME");
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");

  function openAdd(label: SavedAddressLabel) {
    setEditing(null);
    setDefaultLabel(label);
    setModalOpen(true);
    setError("");
  }

  function openEdit(item: SavedAddress) {
    setEditing(item);
    setDefaultLabel(item.label);
    setModalOpen(true);
    setError("");
  }

  async function onDelete(item: SavedAddress) {
    if (typeof window !== "undefined" && !window.confirm(`Remove "${savedAddressDisplayLabel(item)}" address?`)) {
      return;
    }
    setBusyId(item.id);
    setError("");
    try {
      await removeUserAddress(item.id, token);
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : "Could not delete address");
    } finally {
      setBusyId("");
    }
  }

  async function onMakeDefault(item: SavedAddress) {
    setBusyId(item.id);
    setError("");
    try {
      const { saved } = await saveUserAddress({ ...item, isDefault: true }, item.id, token);
      writeSavedLocation(toSavedLocationFromAddress(saved));
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : "Could not update default address");
    } finally {
      setBusyId("");
    }
  }

  return (
    <section id="addresses" className="mt-4 rounded-3xl bg-white p-5 ring-1 ring-[var(--border)]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--primary)]">
            Locations
          </p>
          <h2 className="mt-1 text-lg font-semibold text-[var(--text)]">Saved addresses</h2>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            Save Home, Work / Office, or another person&apos;s address for faster bookings.
          </p>
        </div>
        <button
          type="button"
          onClick={() => openAdd("HOME")}
          className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--primary)] px-3.5 text-xs font-semibold text-white"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden />
          Add address
        </button>
      </div>

      {/* Quick add chips */}
      <div className="mt-3 flex flex-wrap gap-2">
        {(
          [
            ["HOME", "Add Home"],
            ["WORK", "Add Work / Office"],
            ["OTHER", "Add Other / Friend"],
          ] as const
        ).map(([val, text]) => (
          <button
            key={val}
            type="button"
            onClick={() => openAdd(val)}
            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[var(--border)] bg-slate-50 px-3 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            <AddressLabelIcon label={val} className="h-3.5 w-3.5 text-[#0f766e]" />
            {text}
          </button>
        ))}
      </div>

      {error ? <p className="mt-3 text-sm text-rose-600">{error}</p> : null}

      {addresses.length === 0 ? (
        <p className="mt-4 rounded-2xl border border-dashed border-[var(--border)] bg-slate-50 px-4 py-5 text-center text-sm text-[var(--text-muted)]">
          No saved addresses yet. Add your Home, Work / Office, or another person&apos;s address above.
        </p>
      ) : (
        <ul className="mt-4 space-y-2.5">
          {addresses.map((item) => {
            const label = savedAddressDisplayLabel(item);
            const full = savedAddressFullLine(item);
            const busy = busyId === item.id;
            return (
              <li
                key={item.id}
                className="rounded-2xl border border-[var(--border)] bg-slate-50/60 p-3.5"
              >
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-[#0f766e] ring-1 ring-slate-200">
                    <AddressLabelIcon label={item.label} className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900">{label}</span>
                      {item.isDefault ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-700 ring-1 ring-emerald-200">
                          <Star className="h-2.5 w-2.5 fill-current" aria-hidden />
                          Default
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600">{full}</p>
                    {item.recipientName || item.recipientPhone ? (
                      <p className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-[#0f3d38]">
                        <UserRound className="h-3 w-3" aria-hidden />
                        {[item.recipientName, item.recipientPhone].filter(Boolean).join(" · ")}
                      </p>
                    ) : null}
                    <div className="mt-2.5 flex flex-wrap items-center gap-2">
                      {!item.isDefault ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void onMakeDefault(item)}
                          className="text-xs font-semibold text-[var(--primary)] hover:underline disabled:opacity-50"
                        >
                          Set default
                        </button>
                      ) : null}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => openEdit(item)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 hover:underline disabled:opacity-50"
                      >
                        <Pencil className="h-3 w-3" aria-hidden />
                        Edit
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void onDelete(item)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 hover:underline disabled:opacity-50"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden />
                        Remove
                      </button>
                    </div>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {modalOpen ? (
        <AddressFormModal
          initial={editing}
          defaultLabel={defaultLabel}
          onClose={() => setModalOpen(false)}
          onSaved={(saved) => {
            setModalOpen(false);
            if (saved.isDefault) {
              writeSavedLocation(toSavedLocationFromAddress(saved));
            }
          }}
        />
      ) : null}
    </section>
  );
}
