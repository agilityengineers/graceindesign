import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, eq, ne, sql } from "drizzle-orm";
import { requireArea } from "@/lib/auth/session";
import { db, products, productFiles, orderItems } from "@/lib/db";
import { getMediaMap, resolveImg } from "@/lib/data/media";
import { SHELVES, SHELF_KEYS, onShelf } from "@/lib/shelves";
import AdminShell from "@/components/admin/AdminShell";
import { Card, Field } from "@/components/admin/ui";
import Toast from "@/components/admin/Toast";
import ConfirmButton from "@/components/admin/Confirm";
import ImagePicker from "@/components/admin/ImagePicker";
import GalleryEditor from "@/components/admin/GalleryEditor";
import ProductFileUpload from "@/components/admin/ProductFileUpload";
import { saveShopProduct, deleteShopProduct, shopFileAction } from "@/lib/actions/store";
import { OWN_RETAILER, PRODUCT_FILE_MAX_MB, fileSizeLabel, formatCents, isCheckoutUrl, shopPath } from "@/lib/store";

export const metadata = { title: "Shop product" };
export const dynamic = "force-dynamic";
const dollars = (c: number | null) => (c == null ? "" : (c / 100).toFixed(c % 100 === 0 ? 0 : 2));

/** One product sold here: what the shop page says, its pictures, the files buyers receive, and the ThriveCart checkout that takes the payment. */
export default async function ShopProductAdmin({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireArea("products");
  const id = Number((await params).id);
  const p = Number.isInteger(id) ? await db.query.products.findFirst({ where: eq(products.id, id) }) : null;
  if (!p || p.retailer !== OWN_RETAILER) notFound();
  const [files, others, map, [{ sold }]] = await Promise.all([
    db.select().from(productFiles).where(eq(productFiles.productId, p.id)).orderBy(asc(productFiles.sort), asc(productFiles.id)),
    db.select({ id: products.id, title: products.title, priceCents: products.priceCents }).from(products).where(and(eq(products.retailer, OWN_RETAILER), ne(products.id, p.id))).orderBy(asc(products.sort), asc(products.id)),
    getMediaMap(),
    db.select({ sold: sql<number>`count(*)` }).from(orderItems).where(eq(orderItems.productId, p.id)),
  ]);
  const hasBundleFiles = p.bundleOf.length > 0;
  const checks: [string, boolean, string][] = [
    ["Price", p.priceCents != null, "Set a price"],
    ["Checkout link", isCheckoutUrl(p.checkoutUrl), "Paste the ThriveCart checkout link, or the Buy button reads “Coming soon”"],
    ["Files", files.length > 0 || hasBundleFiles, "Upload at least one file, or tick the products this bundle contains"],
    ["Main photo", !!p.imageUrl, "Add a photo so the card isn't blank"],
    ["Shown in the shop", p.isActive, "Tick “Show in the shop” when it is ready"],
  ];
  const ready = checks.every((c) => c[1]);
  return (
    <AdminShell user={user} active="products" title={p.title} subtitle={`Sold here · ${p.isActive ? "shown in the shop" : "hidden"} · ${Number(sold)} sold`} actions={<Link href={shopPath(p.slug || "")} target="_blank" className="btn btn-ghost btn-sm" style={{ height: 40, borderRadius: 10 }}>{p.isActive ? "View in the shop ↗" : "Preview ↗"}</Link>}>
      <Toast />
      <Link href="/admin/products" className="link-btn" style={{ alignSelf: "flex-start" }}>← All products</Link>
      <div role="status" style={{ display: "flex", gap: 14, flexWrap: "wrap", alignItems: "center", padding: "10px 14px", borderRadius: 10, fontSize: 12.5, background: ready ? "#eaf6ee" : "#fff6e5", border: `1px solid ${ready ? "#cfe8d6" : "#f3dfb6"}` }}>
        <strong>{ready ? "Ready to sell" : "Before this can sell"}</strong>
        {checks.map(([label, ok, hint]) => <span key={label} title={ok ? "" : hint} style={{ color: ok ? "#1f6b3f" : "#7a5a00" }}>{ok ? "✓" : "○"} {label}</span>)}
        {!ready && <span style={{ flexBasis: "100%", color: "#4b5569" }}>{checks.filter((c) => !c[1]).map((c) => c[2]).join(" · ")}</span>}
      </div>

      <form action={saveShopProduct} encType="multipart/form-data" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        <input type="hidden" name="productId" value={p.id} />
        <Card title="What the shop page says">
          <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 2fr) minmax(0, 1fr)", gap: 12 }}>
            <Field label="Title"><input name="title" defaultValue={p.title} required className="admin-input" /></Field>
            <Field label="Page address: /shop/…"><input name="slug" defaultValue={p.slug || ""} className="admin-input" /></Field>
            <Field label="Short description (cards, top of the page, search results)" span><textarea name="description" defaultValue={p.description || ""} rows={2} maxLength={300} className="admin-input" /></Field>
            <Field label="Full description (the “About” section; blank lines make paragraphs)" span><textarea name="long_description" defaultValue={p.longDescription || ""} rows={9} className="admin-input" /></Field>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(5, minmax(0, 1fr))", gap: 12 }}>
            <Field label="Price (USD)"><input name="price" defaultValue={dollars(p.priceCents)} inputMode="decimal" placeholder="12.00" className="admin-input" /></Field>
            <Field label="“Was” price (optional)"><input name="compare_at" defaultValue={dollars(p.compareAtCents)} inputMode="decimal" placeholder="20.00" className="admin-input" /></Field>
            <Field label="Category"><input name="category" defaultValue={p.category} list="shopcats" className="admin-input" /></Field>
            <Field label="Badge on the photo"><input name="tag" defaultValue={p.tag || ""} placeholder="e.g. New" className="admin-input" /></Field>
            <Field label="Format line"><input name="type" defaultValue={p.type} placeholder="Digital download" className="admin-input" /></Field>
          </div>
          <datalist id="shopcats">{Array.from(new Set(["Guides & checklists", "Bundles", "Workbooks", "Templates", p.category])).map((c) => <option key={c} value={c} />)}</datalist>
          <span style={{ fontSize: 11, color: "#8c95a8" }}>The “was” price shows crossed out with the saving beside it: use it for a sale, or for what a bundle&apos;s contents cost separately. The price here is what the page shows; the amount actually charged is the one set on the ThriveCart product, so keep the two the same.</span>
        </Card>

        <Card title="Pictures" sub="The main photo is the card and the first picture on the page; previews follow it as thumbnails.">
          <ImagePicker label="Main photo" name="image" fileName="image_file" defaultValue={p.imageUrl || ""} preview={p.imageUrl ? resolveImg(map, p.imageUrl) : undefined} width={160} height={120} />
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <span className="label-caps">Preview pictures</span>
            <GalleryEditor initial={(p.images || []).map((ref) => ({ ref, preview: resolveImg(map, ref) }))} />
          </div>
        </Card>

        <Card title="Checkout (ThriveCart)" sub="ThriveCart takes the payment and tells this site about the sale; the site then emails the buyer their files.">
          <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 2fr) minmax(0, 1fr)", gap: 12 }}>
            <Field label="ThriveCart checkout link"><input name="checkout_url" defaultValue={p.checkoutUrl || ""} placeholder="https://youraccount.thrivecart.com/product-name/" className="admin-input" /></Field>
            <Field label="ThriveCart product ID"><input name="tc_refs" defaultValue={p.tcRefs.map((r) => (r.startsWith("product-") ? r.slice(8) : r)).join(", ")} placeholder="e.g. 12" className="admin-input" /></Field>
          </div>
          <span style={{ fontSize: 11, color: "#8c95a8", lineHeight: 1.6 }}>The link is the product&apos;s checkout URL in ThriveCart (Products → the product → Get URL). The ID is the number ThriveCart gives the product; you can leave it empty, because the first sale through the Buy button fills it in. If this product is also offered as an order bump or an upsell on another checkout, add that code too (for example <code>bump-12</code> or <code>upsell-3</code>), separated by commas, so those sales deliver it as well.</span>
        </Card>

        {others.length > 0 && (
          <Card title="Bundle" sub="Tick the products this one contains. Someone who buys this product also receives every ticked product's files.">
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {others.map((o) => <label key={o.id} style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, cursor: "pointer" }}><input type="checkbox" name="bundle_of" value={o.id} defaultChecked={p.bundleOf.includes(o.id)} />{o.title}<span style={{ color: "#8c95a8" }}>{formatCents(o.priceCents)}</span></label>)}
            </div>
          </Card>
        )}

        <Card title="Where it shows">
          <div style={{ display: "flex", gap: 18, alignItems: "center", flexWrap: "wrap", fontSize: 13 }}>
            <label style={{ display: "flex", gap: 6, alignItems: "center", cursor: "pointer", fontWeight: 600 }}><input type="checkbox" name="is_active" defaultChecked={p.isActive} />Show in the shop</label>
            <label style={{ display: "flex", gap: 6, alignItems: "center", cursor: "pointer" }} title="First three featured products lead the shop page; the first four catalog items featured show on the homepage"><input type="checkbox" name="featured" defaultChecked={p.featured} />Featured (top of the shop, homepage row)</label>
            {SHELF_KEYS.map((k) => <label key={k} style={{ display: "flex", gap: 6, alignItems: "center", cursor: "pointer" }} title={`Also shows on ${SHELVES[k].where}`}><input type="checkbox" name="shelves" value={k} defaultChecked={onShelf(p.shelves, k)} />{SHELVES[k].name}</label>)}
          </div>
          <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
            <button type="submit" className="btn btn-navy btn-sm" style={{ height: 40, borderRadius: 10 }}>Save product</button>
            <span style={{ fontSize: 11, color: "#8c95a8" }}>Hidden products can still be previewed by signed-in team members.</span>
          </div>
        </Card>
      </form>

      <Card title="Files buyers receive" sub={`Stored privately: only a buyer's order link can download them. Any file type, up to ${PRODUCT_FILE_MAX_MB} MB each.`} action={<ProductFileUpload productId={p.id} />}>
        {files.length === 0 && <p style={{ fontSize: 13, color: "#8c95a8", margin: 0 }}>{hasBundleFiles ? "No files of its own: buyers receive the files of the products ticked under Bundle." : "No files yet. Upload the PDF (or zip) buyers should get."}</p>}
        {files.map((f, i) => (
          <div key={f.id} style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", padding: "10px 12px", borderRadius: 10, border: "1px solid #eef0f4" }}>
            <form action={shopFileAction} style={{ display: "flex", gap: 8, alignItems: "center", flex: "1 1 320px", minWidth: 0 }}>
              <input type="hidden" name="productId" value={p.id} /><input type="hidden" name="fileId" value={f.id} /><input type="hidden" name="op" value="rename" />
              <input name="name" defaultValue={f.name} aria-label="File name the buyer sees" className="admin-input admin-input-sm" />
              <button type="submit" className="link-btn">Rename</button>
            </form>
            <span style={{ fontSize: 12, color: "#6b7486", whiteSpace: "nowrap" }}>{fileSizeLabel(f.size)}</span>
            {i > 0 && <form action={shopFileAction}><input type="hidden" name="productId" value={p.id} /><input type="hidden" name="fileId" value={f.id} /><input type="hidden" name="op" value="top" /><button type="submit" className="link-btn">Move to top</button></form>}
            <form action={shopFileAction}><input type="hidden" name="productId" value={p.id} /><input type="hidden" name="fileId" value={f.id} /><input type="hidden" name="op" value="delete" /><ConfirmButton message={`Remove “${f.name}”? Buyers will no longer be able to download it.`}>Remove</ConfirmButton></form>
          </div>
        ))}
      </Card>

      <form action={deleteShopProduct} style={{ alignSelf: "flex-start" }}>
        <input type="hidden" name="productId" value={p.id} />
        <ConfirmButton message={`Delete “${p.title}”? Its page, files and reviews are removed. Past orders keep their record, but can no longer download it.`}>Delete this product</ConfirmButton>
      </form>
    </AdminShell>
  );
}
