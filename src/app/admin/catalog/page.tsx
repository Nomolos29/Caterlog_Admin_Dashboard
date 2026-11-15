"use client";

import { useEffect, useState } from "react";
import { Package, Layers, Sparkles, MapPin } from "lucide-react";

interface CatalogPayload {
  products: Array<{
    id: string;
    skuCode: string;
    name: string;
    category: string | null;
    priceNaira: number;
    stockTotal: number;
    stockReserved: number;
    isActive: boolean;
    vendor: { id: string; businessName: string; slug: string };
  }>;
  resellerListings: Array<{
    id: string;
    skuCode: string;
    productName: string;
    vendorCostNaira: number;
    resellerPriceNaira: number;
    markupNaira: number;
    isActive: boolean;
    createdAt: string;
  }>;
  marketBoostListings: Array<{
    id: string;
    businessName: string;
    category: string;
    baseState: string;
    baseCity: string;
    shippingScope: string;
    allowInterstate: boolean;
    subscriptionPlan: string;
    isPublished: boolean;
    startingPriceNaira: number;
    moq: string;
    vendor: { businessName: string; whatsappPhone: string };
  }>;
}

export default function AdminCatalogPage() {
  const [data, setData] = useState<CatalogPayload | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      setLoading(true);
      const res = await fetch("/api/admin/catalog");
      if (res.ok) {
        setData(await res.json());
      }
      setLoading(false);
    }
    load();
  }, []);

  if (loading) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-400">
        Loading catalog, dropshipping listings &amp; Market Boost directory...
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Catalog, Dropshipping &amp; Market Boost Directory
        </h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Master vendor SKUs, `ResellerProductListing` markup references, and geofenced `MarketBoostListing` wholesale suppliers.
        </p>
      </div>

      {/* Market Boost Subscriptions */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-amber-500" />
          <h2 className="text-base font-semibold text-slate-900">
            Active Market Boost Wholesale Directory (`MarketBoostListing`)
          </h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {(data?.marketBoostListings ?? []).map((m) => (
            <div
              key={m.id}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-bold text-slate-900">{m.businessName}</div>
                  <div className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                    <MapPin className="h-3.5 w-3.5 text-slate-400" />
                    {m.baseCity}, {m.baseState} · {m.category}
                  </div>
                </div>
                <span className="rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700">
                  {m.subscriptionPlan}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 text-xs pt-2 border-t border-slate-100">
                <div>
                  <div className="text-slate-400">Starting Price</div>
                  <div className="font-semibold text-slate-900">
                    ₦{m.startingPriceNaira.toLocaleString()}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">MOQ</div>
                  <div className="font-semibold text-slate-900">{m.moq}</div>
                </div>
                <div>
                  <div className="text-slate-400">Shipping Scope</div>
                  <div className="font-semibold text-emerald-700">{m.shippingScope}</div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Reseller Product Listings */}
      <section className="rounded-2xl border border-slate-200/80 bg-white shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200/80 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-indigo-600" />
            <h2 className="text-base font-semibold text-slate-900">
              Referenced Dropshipper Listings (`ResellerProductListing`)
            </h2>
          </div>
          <span className="text-xs text-slate-500">
            {data?.resellerListings.length ?? 0} active listings
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200/80">
              <tr>
                <th className="px-5 py-3">SKU</th>
                <th className="px-5 py-3">Product Name</th>
                <th className="px-5 py-3">Vendor Cost</th>
                <th className="px-5 py-3">Reseller Price</th>
                <th className="px-5 py-3">Reseller Markup</th>
                <th className="px-5 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(data?.resellerListings ?? []).map((r) => (
                <tr key={r.id} className="hover:bg-slate-50/80">
                  <td className="px-5 py-3.5 font-mono font-semibold text-slate-800">
                    {r.skuCode}
                  </td>
                  <td className="px-5 py-3.5 font-medium text-slate-900">{r.productName}</td>
                  <td className="px-5 py-3.5 tabular-nums text-slate-600">
                    ₦{r.vendorCostNaira.toLocaleString()}
                  </td>
                  <td className="px-5 py-3.5 tabular-nums font-semibold text-slate-900">
                    ₦{r.resellerPriceNaira.toLocaleString()}
                  </td>
                  <td className="px-5 py-3.5 tabular-nums font-semibold text-emerald-700">
                    +₦{r.markupNaira.toLocaleString()}
                  </td>
                  <td className="px-5 py-3.5">
                    <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                      {r.isActive ? "ACTIVE" : "PAUSED"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Master Vendor SKUs */}
      <section className="rounded-2xl border border-slate-200/80 bg-white shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200/80 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Package className="h-4 w-4 text-emerald-600" />
            <h2 className="text-base font-semibold text-slate-900">
              Master Vendor Catalog (`Product`)
            </h2>
          </div>
          <span className="text-xs text-slate-500">
            {data?.products.length ?? 0} master SKUs
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200/80">
              <tr>
                <th className="px-5 py-3">SKU</th>
                <th className="px-5 py-3">Product</th>
                <th className="px-5 py-3">Primary Vendor</th>
                <th className="px-5 py-3">Base Price</th>
                <th className="px-5 py-3">Stock (Total / Reserved)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(data?.products ?? []).map((p) => (
                <tr key={p.id} className="hover:bg-slate-50/80">
                  <td className="px-5 py-3.5 font-mono font-semibold text-slate-800">
                    {p.skuCode}
                  </td>
                  <td className="px-5 py-3.5 font-medium text-slate-900">{p.name}</td>
                  <td className="px-5 py-3.5 text-slate-600">{p.vendor.businessName}</td>
                  <td className="px-5 py-3.5 tabular-nums font-semibold text-slate-900">
                    ₦{p.priceNaira.toLocaleString()}
                  </td>
                  <td className="px-5 py-3.5 tabular-nums">
                    <span className={p.stockTotal > 0 ? "text-emerald-700 font-semibold" : "text-rose-600 font-semibold"}>
                      {p.stockTotal}
                    </span>{" "}
                    <span className="text-slate-400">/ {p.stockReserved} reserved</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
