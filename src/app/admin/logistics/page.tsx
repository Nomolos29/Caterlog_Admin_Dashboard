"use client";

import { useEffect, useState, useCallback } from "react";
import {
  Truck,
  Clock,
  PhoneCall,
  Search,
  ShieldCheck,
  MapPin,
  X,
  RefreshCw,
} from "lucide-react";

interface ShipmentRow {
  id: string;
  shortCode: string;
  orderStatus: string;
  logisticsStatus: string;
  pickupWindow: string;
  courierProvider: string;
  waybillNumber: string | null;
  riderName: string | null;
  riderPhone: string | null;
  deliveryAddress: string | null;
  deliveryLandmark: string | null;
  shieldedVendorPhone: boolean;
  shippingFeeNaira: number;
  totalAmountNaira: number;
  createdAt: string;
  vendor: {
    id: string;
    businessName: string;
    whatsappPhone: string;
    baseCity: string | null;
    baseState: string | null;
  } | null;
  customer: { name: string | null; whatsappPhone: string } | null;
}

const WINDOWS = [
  { key: "", label: "All Pickup Batches", cutoff: "Full day" },
  { key: "10:00 AM", label: "10:00 AM Batch", cutoff: "Cutoff 4:01 PM – 9:30 AM" },
  { key: "1:00 PM", label: "1:00 PM Batch", cutoff: "Cutoff 9:31 AM – 12:30 PM" },
  { key: "4:00 PM", label: "4:00 PM Batch", cutoff: "Cutoff 12:31 PM – 3:30 PM" },
];

const LOGISTICS_STATUSES = [
  { key: "", label: "All Shipments" },
  { key: "AWAITING_PICKUP", label: "Awaiting Pickup" },
  { key: "PICKED_UP", label: "Picked Up" },
  { key: "IN_TRANSIT", label: "In Transit" },
  { key: "DELIVERED", label: "Delivered" },
  { key: "RTO", label: "Returned to Origin (RTO)" },
];

export default function LogisticsDispatchBoardPage() {
  const [shipments, setShipments] = useState<ShipmentRow[]>([]);
  const [batchCounts, setBatchCounts] = useState<Record<string, number>>({
    "10:00 AM": 0,
    "1:00 PM": 0,
    "4:00 PM": 0,
  });
  const [hotlineQuery, setHotlineQuery] = useState("");
  const [windowFilter, setWindowFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);

  // Edit shipment modal
  const [editing, setEditing] = useState<ShipmentRow | null>(null);
  const [editStatus, setEditStatus] = useState("AWAITING_PICKUP");
  const [editCourier, setEditCourier] = useState("SHIPBUBBLE");
  const [editWaybill, setEditWaybill] = useState("");
  const [editRiderName, setEditRiderName] = useState("");
  const [editRiderPhone, setEditRiderPhone] = useState("");
  const [editWindow, setEditWindow] = useState("10:00 AM");

  const loadLogistics = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (hotlineQuery) params.set("hotline", hotlineQuery);
      if (windowFilter) params.set("window", windowFilter);
      if (statusFilter) params.set("logisticsStatus", statusFilter);

      const res = await fetch(`/api/admin/logistics?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setShipments(data.shipments ?? []);
        setBatchCounts(data.batchCounts ?? {});
      }
    } finally {
      setLoading(false);
    }
  }, [hotlineQuery, windowFilter, statusFilter]);

  useEffect(() => {
    const t = setTimeout(() => loadLogistics(), 200);
    return () => clearTimeout(t);
  }, [loadLogistics]);

  function openEdit(row: ShipmentRow) {
    setEditing(row);
    setEditStatus(row.logisticsStatus);
    setEditCourier(row.courierProvider || "SHIPBUBBLE");
    setEditWaybill(row.waybillNumber ?? "");
    setEditRiderName(row.riderName ?? "");
    setEditRiderPhone(row.riderPhone ?? "");
    setEditWindow(row.pickupWindow || "10:00 AM");
  }

  async function saveShipment() {
    if (!editing) return;
    const res = await fetch("/api/admin/logistics", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        orderId: editing.id,
        logisticsStatus: editStatus,
        courierProvider: editCourier,
        waybillNumber: editWaybill,
        riderName: editRiderName,
        riderPhone: editRiderPhone,
        pickupWindow: editWindow,
      }),
    });
    if (res.ok) {
      setNotice(`Updated waybill & rider tracking for ${editing.shortCode}.`);
      setEditing(null);
      loadLogistics();
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Logistics &amp; Scheduled Pickup Dispatch Board
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Command board for $15 Scheduled Pickup and $20 Pro Concierge Express orders across Shipbubble, Kwik &amp; GIGL.
          </p>
        </div>
        <button
          onClick={loadLogistics}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 shadow-xs cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh Board
        </button>
      </div>

      {/* Caterlog Care Hotline Lookup */}
      <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 sm:p-5 space-y-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-emerald-900">
          <PhoneCall className="h-4 w-4 text-emerald-700" />
          <span>Caterlog Care Hotline Lookup ($20 Pro Concierge Shielded Vendor Support)</span>
        </div>
        <div className="relative">
          <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={hotlineQuery}
            onChange={(e) => setHotlineQuery(e.target.value)}
            placeholder="Type caller's buyer phone, order code, waybill number, or rider phone for instant live status..."
            className="w-full rounded-xl border border-emerald-200 bg-white pl-10 pr-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 shadow-xs focus:outline-none focus:border-emerald-500"
          />
        </div>
      </div>

      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800 flex items-center justify-between">
          <span>{notice}</span>
          <button onClick={() => setNotice(null)} className="underline cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {/* 3 Daily Pickup Batch Queues */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {WINDOWS.map((w) => {
          const active = windowFilter === w.key;
          const count =
            w.key === ""
              ? Object.values(batchCounts).reduce((a, b) => a + b, 0)
              : batchCounts[w.key] ?? 0;
          return (
            <button
              key={w.key || "all"}
              onClick={() => setWindowFilter(w.key)}
              className={`rounded-2xl border p-4 text-left transition cursor-pointer ${
                active
                  ? "border-slate-900 bg-slate-900 text-white shadow-md"
                  : "border-slate-200 bg-white text-slate-900 hover:border-slate-300"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5" />
                  {w.label}
                </span>
                <span className="text-lg font-bold tabular-nums">{count}</span>
              </div>
              <div
                className={`text-[11px] mt-1 ${
                  active ? "text-slate-300" : "text-slate-500"
                }`}
              >
                {w.cutoff}
              </div>
            </button>
          );
        })}
      </div>

      {/* Status Filter Pills */}
      <div className="flex flex-wrap gap-2">
        {LOGISTICS_STATUSES.map((s) => (
          <button
            key={s.key || "all"}
            onClick={() => setStatusFilter(s.key)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold border transition cursor-pointer ${
              statusFilter === s.key
                ? "bg-slate-900 text-white border-slate-900"
                : "bg-white text-slate-600 border-slate-200 hover:border-slate-300"
            }`}
          >
            {s.label}
          </button>
        ))}
      </div>

      {/* Live Waybill & Rider Table */}
      <div className="rounded-2xl border border-slate-200/80 bg-white shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200/80">
              <tr>
                <th className="px-4 py-3.5">Order &amp; Batch Window</th>
                <th className="px-4 py-3.5">Vendor Pickup &amp; Buyer Drop-off</th>
                <th className="px-4 py-3.5">Courier, Waybill &amp; Rider</th>
                <th className="px-4 py-3.5">Shipment Status</th>
                <th className="px-4 py-3.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-5 py-12 text-center text-slate-400">
                    Loading pickup queues...
                  </td>
                </tr>
              ) : shipments.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-12 text-center text-slate-400">
                    No shipments match the selected batch or filter.
                  </td>
                </tr>
              ) : (
                shipments.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/80 transition">
                    <td className="px-4 py-3.5 align-top">
                      <div className="font-mono font-bold text-slate-900 text-sm">
                        {s.shortCode}
                      </div>
                      <span className="mt-1 inline-flex items-center gap-1 rounded-md bg-indigo-50 border border-indigo-100 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
                        <Clock className="h-3 w-3" />
                        {s.pickupWindow}
                      </span>
                      {s.shieldedVendorPhone && (
                        <div className="mt-1 inline-flex items-center gap-1 rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                          <ShieldCheck className="h-3 w-3" />
                          Pro Concierge Shielded
                        </div>
                      )}
                    </td>

                    <td className="px-4 py-3.5 align-top space-y-1">
                      <div className="font-semibold text-slate-900">
                        Pickup: {s.vendor?.businessName ?? "Unknown"} (
                        {s.vendor?.baseCity ?? "Lagos"})
                      </div>
                      <div className="text-slate-600">
                        Buyer: {s.customer?.name ?? "Guest"} ·{" "}
                        <span className="font-mono">{s.customer?.whatsappPhone ?? "—"}</span>
                      </div>
                      {s.deliveryAddress && (
                        <div className="text-[11px] text-slate-500 flex items-start gap-1">
                          <MapPin className="h-3 w-3 shrink-0 mt-0.5 text-slate-400" />
                          <span>{s.deliveryAddress}</span>
                        </div>
                      )}
                    </td>

                    <td className="px-4 py-3.5 align-top space-y-0.5">
                      <div className="font-semibold text-slate-900 flex items-center gap-1">
                        <Truck className="h-3.5 w-3.5 text-slate-500" />
                        {s.courierProvider}
                      </div>
                      <div className="font-mono text-[11px] text-slate-600">
                        Waybill: {s.waybillNumber ?? "Unassigned"}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Rider: {s.riderName ?? "Pending"}{" "}
                        {s.riderPhone ? `(${s.riderPhone})` : ""}
                      </div>
                    </td>

                    <td className="px-4 py-3.5 align-top">
                      <span
                        className={`inline-flex rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${
                          s.logisticsStatus === "DELIVERED"
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : s.logisticsStatus === "RTO"
                            ? "bg-rose-50 text-rose-700 border-rose-200"
                            : s.logisticsStatus === "IN_TRANSIT"
                            ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                            : "bg-amber-50 text-amber-800 border-amber-200"
                        }`}
                      >
                        {s.logisticsStatus}
                      </span>
                    </td>

                    <td className="px-4 py-3.5 align-top text-right">
                      <button
                        onClick={() => openEdit(s)}
                        className="rounded-lg bg-slate-900 hover:bg-slate-800 px-3 py-1.5 text-[11px] font-semibold text-white cursor-pointer"
                      >
                        Update Rider / Status
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Edit Shipment Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                Update Shipment — {editing.shortCode}
              </h3>
              <button
                onClick={() => setEditing(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-slate-600 font-medium mb-1">
                  Logistics Status
                </label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-slate-900"
                >
                  <option value="AWAITING_PICKUP">AWAITING_PICKUP</option>
                  <option value="PICKED_UP">PICKED_UP</option>
                  <option value="IN_TRANSIT">IN_TRANSIT</option>
                  <option value="DELIVERED">DELIVERED</option>
                  <option value="RTO">RTO</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-600 font-medium mb-1">
                  Pickup Window
                </label>
                <select
                  value={editWindow}
                  onChange={(e) => setEditWindow(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-slate-900"
                >
                  <option value="10:00 AM">10:00 AM</option>
                  <option value="1:00 PM">1:00 PM</option>
                  <option value="4:00 PM">4:00 PM</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-600 font-medium mb-1">
                  Courier Provider
                </label>
                <select
                  value={editCourier}
                  onChange={(e) => setEditCourier(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-slate-900"
                >
                  <option value="SHIPBUBBLE">Shipbubble</option>
                  <option value="KWIK">Kwik Delivery</option>
                  <option value="GIGL">GIG Logistics</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-600 font-medium mb-1">
                  Waybill Number
                </label>
                <input
                  type="text"
                  value={editWaybill}
                  onChange={(e) => setEditWaybill(e.target.value)}
                  placeholder="SB-892014"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-slate-900 font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-600 font-medium mb-1">
                  Rider Name
                </label>
                <input
                  type="text"
                  value={editRiderName}
                  onChange={(e) => setEditRiderName(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-slate-900"
                />
              </div>
              <div>
                <label className="block text-slate-600 font-medium mb-1">
                  Rider Phone
                </label>
                <input
                  type="text"
                  value={editRiderPhone}
                  onChange={(e) => setEditRiderPhone(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-slate-900 font-mono"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-600 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={saveShipment}
                className="rounded-xl bg-slate-900 hover:bg-slate-800 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                Save Tracking Update
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
