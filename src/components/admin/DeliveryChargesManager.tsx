"use client";

import { useActionState, useTransition } from "react";
import { FiPlus, FiTrash2 } from "react-icons/fi";
import {
  saveDeliveryLocationAction,
  deleteDeliveryLocationAction,
  updateDefaultDeliveryChargeAction,
  type ActionState,
} from "@/lib/actions/admin";
import { inputClasses } from "@/components/admin/AdminUI";

export type DeliveryLocationRow = {
  id: string;
  name: string;
  aliases: string[];
  charge: number;
  is_active: boolean;
};

function Status({ state, pending }: { state: ActionState; pending: boolean }) {
  if (pending) return <span className="text-xs text-ink/50">Saving…</span>;
  if (state?.error) return <span className="text-xs font-semibold text-red-600">{state.error}</span>;
  if (state?.success) return <span className="text-xs font-semibold text-green-700">Saved</span>;
  return null;
}

function LocationForm({ loc }: { loc?: DeliveryLocationRow }) {
  const action = saveDeliveryLocationAction.bind(null, loc?.id ?? null);
  const [state, formAction, pending] = useActionState<ActionState, FormData>(action, null);
  const [deleting, startDelete] = useTransition();

  return (
    <form action={formAction} className="grid grid-cols-2 md:grid-cols-[1.2fr_1.6fr_110px_auto_auto] gap-3 items-end p-4">
      <label className="col-span-2 md:col-span-1 text-xs text-ink/60">
        Location
        <input name="name" required defaultValue={loc?.name} placeholder="e.g. Ankuli" className={`${inputClasses} mt-1`} />
      </label>
      <label className="col-span-2 md:col-span-1 text-xs text-ink/60">
        Other spellings (comma separated)
        <input
          name="aliases"
          defaultValue={loc?.aliases.join(", ")}
          placeholder="e.g. ankoli, ankuli colony"
          className={`${inputClasses} mt-1`}
        />
      </label>
      <label className="text-xs text-ink/60">
        Charge (₹)
        <input
          name="charge"
          type="number"
          min={0}
          max={2000}
          step="1"
          required
          defaultValue={loc?.charge ?? 10}
          className={`${inputClasses} mt-1`}
        />
      </label>
      <label className="flex items-center gap-2 text-sm text-ink/70 pb-3">
        <input type="checkbox" name="isActive" defaultChecked={loc?.is_active ?? true} className="w-4 h-4 accent-rose" />
        Active
      </label>
      <div className="col-span-2 md:col-span-1 flex items-center gap-2 pb-1.5">
        <button
          type="submit"
          disabled={pending}
          className="inline-flex items-center gap-1.5 rounded-full bg-brown text-cream-light text-sm font-semibold px-5 py-2 hover:bg-rose transition-colors disabled:opacity-50"
        >
          {loc ? "Save" : (
            <>
              <FiPlus /> Add
            </>
          )}
        </button>
        {loc && (
          <button
            type="button"
            disabled={deleting}
            aria-label={`Remove ${loc.name}`}
            onClick={() =>
              confirm(`Remove ${loc.name}? Addresses there will use the default charge.`) &&
              startDelete(() => deleteDeliveryLocationAction(loc.id))
            }
            className="p-2 rounded-full text-red-600 hover:bg-red-50 disabled:opacity-50"
          >
            <FiTrash2 />
          </button>
        )}
        <Status state={state} pending={pending} />
      </div>
    </form>
  );
}

export default function DeliveryChargesManager({
  locations,
  defaultCharge,
}: {
  locations: DeliveryLocationRow[];
  defaultCharge: number;
}) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(updateDefaultDeliveryChargeAction, null);

  return (
    <div className="space-y-6">
      <form action={formAction} className="bg-cream rounded-2xl p-5 flex flex-wrap items-end gap-4">
        <label className="text-sm text-ink/70">
          <span className="block font-semibold text-brown mb-1">Default charge (any other address)</span>
          <input
            name="defaultCharge"
            type="number"
            min={0}
            max={2000}
            step="1"
            defaultValue={defaultCharge}
            className={`${inputClasses} w-36`}
          />
        </label>
        <button
          type="submit"
          disabled={pending}
          className="rounded-full bg-brown text-cream-light text-sm font-semibold px-5 py-2.5 hover:bg-rose transition-colors disabled:opacity-50"
        >
          Save default
        </button>
        <Status state={state} pending={pending} />
      </form>

      <div className="bg-cream rounded-2xl">
        <h2 className="font-heading text-lg text-brown px-4 pt-4">Locations</h2>
        <p className="text-xs text-ink/55 px-4">
          If the customer&apos;s address contains a location name (or one of its other spellings), that charge is used.
        </p>
        <div className="divide-y divide-brown/10">
          {locations.map((loc) => (
            <LocationForm key={`${loc.id}-${loc.charge}-${loc.is_active}-${loc.name}`} loc={loc} />
          ))}
        </div>
      </div>

      <div className="bg-cream rounded-2xl">
        <h2 className="font-heading text-lg text-brown px-4 pt-4">Add a new location</h2>
        <LocationForm key={`new-${locations.length}`} />
      </div>
    </div>
  );
}
