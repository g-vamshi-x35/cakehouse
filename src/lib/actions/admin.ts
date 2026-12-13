"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { CATALOG_TAG } from "@/lib/supabase/public";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { cleanText, isValidEmail, isValidName, isValidPhone, normalizePhone } from "@/lib/security/validate";
import { createAdminClient } from "@/lib/supabase/admin";
import type { OrderStatus, PaymentStatus } from "@/lib/supabase/types";
import { ORDER_STATUS_LABELS } from "@/components/account/OrderStatusBadge";

export type ActionState = { error?: string; success?: boolean } | null;

async function requireOwnerClient() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Not authenticated");
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (profile?.role !== "owner") throw new Error("Not authorized");
  return { supabase, user };
}

async function requireStaffClient() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Not authenticated");
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (profile?.role !== "owner" && profile?.role !== "employee") throw new Error("Not authorized");
  return { supabase, user, role: profile.role };
}

async function logActivity(action: string, entityType?: string, entityId?: string) {
  const { supabase, user } = await requireStaffClient();
  await supabase.from("activity_log").insert({ actor_id: user.id, action, entity_type: entityType, entity_id: entityId });
}

// ---------- Products ----------

export async function saveProductAction(
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  const { supabase } = await requireOwnerClient();

  const id = String(formData.get("id") || "");
  const name = String(formData.get("name") || "").trim();
  const slug = String(formData.get("slug") || "").trim().toLowerCase().replace(/\s+/g, "-");
  const categoryId = String(formData.get("categoryId") || "");
  const description = String(formData.get("description") || "").trim();
  const ingredients = String(formData.get("ingredients") || "").trim();
  const price500 = Number(formData.get("price500")) || null;
  const price1000 = Number(formData.get("price1000")) || null;
  const basePrice = Number(formData.get("basePrice")) || null;
  const isFeatured = formData.get("isFeatured") === "on";
  const isActive = formData.get("isActive") === "on";
  const imageUrl = String(formData.get("imageUrl") || "").trim();

  if (!name || !slug) return { error: "Name and slug are required." };

  const payload = {
    name,
    slug,
    category_id: categoryId || null,
    description,
    ingredients,
    price_500: price500,
    price_1000: price1000,
    base_price: basePrice,
    is_featured: isFeatured,
    is_active: isActive,
  };

  let productId = id;
  if (id) {
    const { error } = await supabase.from("products").update(payload).eq("id", id);
    if (error) return { error: error.message };
  } else {
    const { data, error } = await supabase.from("products").insert(payload).select("id").single();
    if (error) return { error: error.message };
    productId = data.id;
  }

  if (imageUrl) {
    await supabase.from("product_images").insert({ product_id: productId, url: imageUrl, sort_order: 0 });
  }

  await logActivity(id ? "Updated product" : "Created product", "product", productId);
  revalidatePath("/dashboard/owner/products");
  revalidateTag(CATALOG_TAG);
  redirect("/dashboard/owner/products");
}

export async function deleteProductAction(productId: string) {
  const { supabase } = await requireOwnerClient();
  await supabase.from("products").delete().eq("id", productId);
  await logActivity("Deleted product", "product", productId);
  revalidatePath("/dashboard/owner/products");
  revalidateTag(CATALOG_TAG);
}

// ---------- Categories ----------

export async function addCategoryAction(
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  const { supabase } = await requireOwnerClient();
  const name = String(formData.get("name") || "").trim();
  const slug = String(formData.get("slug") || "").trim().toLowerCase().replace(/\s+/g, "-");
  if (!name || !slug) return { error: "Name and slug are required." };

  const { error } = await supabase.from("categories").insert({ name, slug });
  if (error) return { error: error.message };
  revalidatePath("/dashboard/owner/categories");
  revalidateTag(CATALOG_TAG);
  return { success: true };
}

export async function deleteCategoryAction(categoryId: string) {
  const { supabase } = await requireOwnerClient();
  await supabase.from("categories").delete().eq("id", categoryId);
  revalidatePath("/dashboard/owner/categories");
  revalidateTag(CATALOG_TAG);
}

// ---------- Inventory ----------

export async function addInventoryItemAction(
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  const { supabase } = await requireStaffClient();
  const name = String(formData.get("name") || "").trim();
  const unit = String(formData.get("unit") || "kg").trim();
  const quantity = Number(formData.get("quantity")) || 0;
  const lowStockThreshold = Number(formData.get("lowStockThreshold")) || 5;
  if (!name) return { error: "Item name is required." };

  const { error } = await supabase
    .from("inventory_items")
    .insert({ name, unit, quantity, low_stock_threshold: lowStockThreshold });
  if (error) return { error: error.message };
  revalidatePath("/dashboard/owner/inventory");
  revalidatePath("/dashboard/employee/inventory");
  return { success: true };
}

export async function updateInventoryQtyAction(itemId: string, quantity: number) {
  const { supabase } = await requireStaffClient();
  await supabase.from("inventory_items").update({ quantity, updated_at: new Date().toISOString() }).eq("id", itemId);
  revalidatePath("/dashboard/owner/inventory");
  revalidatePath("/dashboard/employee/inventory");
}

export async function deleteInventoryItemAction(itemId: string) {
  const { supabase } = await requireOwnerClient();
  await supabase.from("inventory_items").delete().eq("id", itemId);
  revalidatePath("/dashboard/owner/inventory");
}

// ---------- Orders ----------

export async function updateOrderStatusAction(orderId: string, status: OrderStatus) {
  const { supabase } = await requireStaffClient();
  const { data: order } = await supabase
    .from("orders")
    .update({ order_status: status, updated_at: new Date().toISOString() })
    .eq("id", orderId)
    .select("order_number, customer_id, assigned_delivery_id")
    .maybeSingle();

  if (order?.customer_id) {
    await supabase.from("notifications").insert({
      user_id: order.customer_id,
      title: `Order #${order.order_number}: ${ORDER_STATUS_LABELS[status]}`,
      body: `Your order status has been updated to "${ORDER_STATUS_LABELS[status]}".`,
      type: "order",
    });
  }

  // Let the assigned delivery person know the moment it's ready to pick up
  // — otherwise they'd have no way to know short of refreshing their
  // dashboard themselves.
  if (status === "ready" && order?.assigned_delivery_id) {
    await supabase.from("notifications").insert({
      user_id: order.assigned_delivery_id,
      title: `Order #${order.order_number} is ready for pickup`,
      body: "The kitchen has marked this order ready — head over when you can.",
      type: "order",
    });
  }

  await logActivity(`Order status → ${status}`, "order", orderId);
  revalidatePath("/dashboard/owner/orders");
  revalidatePath("/dashboard/employee/orders");
  revalidatePath(`/dashboard/owner/orders/${orderId}`);
  revalidatePath("/dashboard/delivery");
  revalidatePath("/dashboard/delivery/notifications");
}

export async function confirmAdvancePaymentAction(orderId: string) {
  const { supabase } = await requireStaffClient();
  // Only an order that really has an advance still waiting can be confirmed
  // (never a Pay Later order, never twice).
  const { data: order } = await supabase
    .from("orders")
    .update({ payment_status: "advance_paid" as PaymentStatus, order_status: "confirmed" })
    .eq("id", orderId)
    .in("payment_status", ["advance_pending", "unpaid"])
    .neq("payment_method", "cod")
    .gt("advance_amount", 0)
    .select("order_number, customer_id, advance_amount")
    .maybeSingle();
  if (!order) return;

  if (order?.customer_id) {
    await supabase.from("notifications").insert({
      user_id: order.customer_id,
      title: `Payment confirmed for #${order.order_number}`,
      body: `We've confirmed your advance payment of ₹${order.advance_amount}. Thank you!`,
      type: "payment",
    });
  }

  await logActivity("Confirmed advance payment", "order", orderId);
  revalidatePath("/dashboard/owner/orders");
  revalidatePath(`/dashboard/owner/orders/${orderId}`);
}

export async function markPaidInFullAction(orderId: string) {
  const { supabase } = await requireStaffClient();
  const { data: order } = await supabase
    .from("orders")
    .update({ payment_status: "paid_full" as PaymentStatus })
    .eq("id", orderId)
    .in("payment_status", ["unpaid", "advance_pending", "advance_paid"])
    .select("order_number, customer_id, total")
    .maybeSingle();
  if (!order) return;

  if (order.customer_id) {
    await supabase.from("notifications").insert({
      user_id: order.customer_id,
      title: `Payment received for #${order.order_number}`,
      body: `Thank you! Your order of ₹${order.total} is fully paid.`,
      type: "payment",
    });
  }

  await logActivity("Marked order fully paid", "order", orderId);
  revalidatePath("/dashboard/owner/orders");
  revalidatePath(`/dashboard/owner/orders/${orderId}`);
  revalidatePath(`/dashboard/employee/orders/${orderId}`);
}

export async function assignEmployeeAction(orderId: string, employeeId: string) {
  const { supabase } = await requireOwnerClient();
  await supabase.from("orders").update({ assigned_employee_id: employeeId || null }).eq("id", orderId);
  revalidatePath("/dashboard/owner/orders");
  revalidatePath(`/dashboard/owner/orders/${orderId}`);
}

export async function assignDeliveryAction(orderId: string, deliveryId: string) {
  const { supabase } = await requireStaffClient();
  const { data: order } = await supabase
    .from("orders")
    .update({ assigned_delivery_id: deliveryId || null })
    .eq("id", orderId)
    .select("order_number, delivery_address")
    .maybeSingle();

  if (deliveryId && order) {
    await supabase.from("notifications").insert({
      user_id: deliveryId,
      title: `New delivery assigned: Order #${order.order_number}`,
      body: `Delivering to ${order.delivery_address}. Check your Today list for details.`,
      type: "order",
    });
  }

  revalidatePath("/dashboard/owner/orders");
  revalidatePath(`/dashboard/owner/orders/${orderId}`);
  revalidatePath("/dashboard/employee/orders");
  revalidatePath(`/dashboard/employee/orders/${orderId}`);
  revalidatePath("/dashboard/delivery");
  revalidatePath("/dashboard/delivery/notifications");
}

// ---------- Coupons ----------

export async function addCouponAction(
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  const { supabase } = await requireOwnerClient();
  const code = String(formData.get("code") || "").trim().toUpperCase();
  const discountType = String(formData.get("discountType") || "flat") as "flat" | "percent";
  const discountValue = Number(formData.get("discountValue")) || 0;
  const minOrderAmount = Number(formData.get("minOrderAmount")) || 0;
  const maxUses = Number(formData.get("maxUses")) || null;

  if (!code || discountValue <= 0) return { error: "Please provide a code and a discount value." };

  const { error } = await supabase.from("coupons").insert({
    code,
    discount_type: discountType,
    discount_value: discountValue,
    min_order_amount: minOrderAmount,
    max_uses: maxUses,
  });
  if (error) return { error: error.message };
  revalidatePath("/dashboard/owner/coupons");
  return { success: true };
}

export async function toggleCouponActiveAction(couponId: string, active: boolean) {
  const { supabase } = await requireOwnerClient();
  await supabase.from("coupons").update({ active: !active }).eq("id", couponId);
  revalidatePath("/dashboard/owner/coupons");
}

// ---------- Employees ----------

export async function inviteEmployeeAction(
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  await requireOwnerClient();

  const email = cleanText(formData.get("email"), 254).toLowerCase();
  const fullName = cleanText(formData.get("fullName"), 80);
  const phone = normalizePhone(cleanText(formData.get("phone"), 20));
  const password = String(formData.get("password") || "");
  if (fullName && !isValidName(fullName)) return { error: "Please enter the name using letters only." };
  if (phone && !isValidPhone(phone)) return { error: "Please enter a valid 10-digit mobile number." };
  const roleInput = String(formData.get("role") || "employee");
  if (!["employee", "delivery", "owner"].includes(roleInput)) return { error: "Choose a valid role." };
  const role = roleInput as "employee" | "delivery" | "owner";

  if (!isValidEmail(email) || password.length < 8 || password.length > 72) {
    return { error: "Provide a valid email and a password of at least 8 characters." };
  }

  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName, phone },
  });

  if (error || !data.user) return { error: error?.message || "Could not create the account." };

  await admin.from("profiles").update({ role, full_name: fullName, phone }).eq("id", data.user.id);

  revalidatePath("/dashboard/owner/employees");
  return { success: true };
}

export async function removeEmployeeAction(employeeId: string) {
  const { supabase } = await requireOwnerClient();
  await supabase.from("profiles").update({ role: "customer" }).eq("id", employeeId);
  revalidatePath("/dashboard/owner/employees");
}

// ---------- Banners & Settings ----------

export async function addBannerAction(
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  const { supabase } = await requireOwnerClient();
  const title = String(formData.get("title") || "").trim();
  const subtitle = String(formData.get("subtitle") || "").trim();
  const imageUrl = String(formData.get("imageUrl") || "").trim();
  const linkUrl = String(formData.get("linkUrl") || "").trim();

  if (!imageUrl) return { error: "Please provide an image URL." };

  const { error } = await supabase.from("banners").insert({
    title,
    subtitle,
    image_url: imageUrl,
    link_url: linkUrl || null,
  });
  if (error) return { error: error.message };
  revalidatePath("/dashboard/owner/settings");
  return { success: true };
}

export async function toggleBannerActiveAction(bannerId: string, active: boolean) {
  const { supabase } = await requireOwnerClient();
  await supabase.from("banners").update({ is_active: !active }).eq("id", bannerId);
  revalidatePath("/dashboard/owner/settings");
}

export async function deleteBannerAction(bannerId: string) {
  const { supabase } = await requireOwnerClient();
  await supabase.from("banners").delete().eq("id", bannerId);
  revalidatePath("/dashboard/owner/settings");
}

export async function updateSiteSettingAction(key: string, value: string) {
  const { supabase } = await requireOwnerClient();
  await supabase.from("site_settings").upsert({ key, value: { text: value } });
  revalidatePath("/dashboard/owner/settings");
}

// ---------- Contact messages ----------

export async function markMessageReadAction(messageId: string) {
  const { supabase } = await requireStaffClient();
  await supabase.from("contact_messages").update({ is_read: true }).eq("id", messageId);
  revalidatePath("/dashboard/owner/messages");
}

// ---------- Custom cake requests ----------

export async function quoteCustomCakeAction(
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  const { supabase } = await requireStaffClient();
  const requestId = String(formData.get("requestId") || "");
  const quotedPrice = Number(formData.get("quotedPrice")) || 0;
  const ownerNotes = String(formData.get("ownerNotes") || "").trim();

  if (!quotedPrice) return { error: "Please enter a quoted price." };

  const { data: request, error } = await supabase
    .from("custom_cake_requests")
    .update({ quoted_price: quotedPrice, owner_notes: ownerNotes, status: "quoted" })
    .eq("id", requestId)
    .select("customer_id")
    .single();
  if (error) return { error: error.message };

  // Only logged-in customers have an account to notify in-app — guest
  // requests still get the details via the staff-side WhatsApp button.
  if (request?.customer_id) {
    await supabase.from("notifications").insert({
      user_id: request.customer_id,
      title: "Your custom cake request has a quote",
      body: `Quoted price: ₹${quotedPrice}.${ownerNotes ? ` ${ownerNotes}` : ""} Reply on WhatsApp to confirm and we'll get started.`,
      type: "custom_cake",
    });
  }

  revalidatePath("/dashboard/owner/custom-cakes");
  revalidatePath("/dashboard/employee/custom-cakes");
  revalidatePath("/account/notifications");
  return { success: true };
}

export async function updateCustomCakeStatusAction(requestId: string, status: "approved" | "rejected") {
  const { supabase } = await requireStaffClient();
  const { data: request } = await supabase
    .from("custom_cake_requests")
    .update({ status })
    .eq("id", requestId)
    .select("customer_id, quoted_price, owner_notes")
    .single();

  if (request?.customer_id) {
    const body =
      status === "approved"
        ? `Your custom cake request has been approved!${request.quoted_price ? ` Price: ₹${request.quoted_price}.` : ""}${
            request.owner_notes ? ` ${request.owner_notes}` : ""
          } We'll get started on it.`
        : "We're not able to take on this request right now. Message us on WhatsApp if you'd like to discuss other options.";
    await supabase.from("notifications").insert({
      user_id: request.customer_id,
      title: status === "approved" ? "Custom cake request approved" : "Custom cake request update",
      body,
      type: "custom_cake",
    });
  }

  revalidatePath("/dashboard/owner/custom-cakes");
  revalidatePath("/dashboard/employee/custom-cakes");
  revalidatePath("/account/notifications");
}

// ---------- Premium Cakes (owner-only price management) ----------

export async function updatePremiumCakeAction(
  cakeId: string,
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  const { supabase } = await requireOwnerClient();

  const rawPrice = String(formData.get("price") ?? "").trim();
  const priceLabel = String(formData.get("priceLabel") ?? "").trim();
  const isActive = formData.get("isActive") === "on";
  const isAvailable = formData.get("isAvailable") === "on";

  let price: number | null = null;
  if (rawPrice !== "") {
    price = Number(rawPrice);
    if (!Number.isFinite(price) || price <= 0 || price > 1_000_000) {
      return { error: "Enter a valid price (a positive number), or leave it empty for “Price on request”." };
    }
    price = Math.round(price * 100) / 100;
  }

  const { error } = await supabase
    .from("premium_cakes")
    .update({
      price,
      price_label: priceLabel || null,
      is_active: isActive,
      is_available: isAvailable,
      updated_at: new Date().toISOString(),
    })
    .eq("id", cakeId);
  if (error) return { error: error.message };

  await logActivity(price == null ? "Cleared premium cake price" : `Set premium cake price to ₹${price}`, "premium_cake", cakeId);
  revalidatePath("/premium-cakes");
  revalidateTag(CATALOG_TAG);
  revalidatePath("/menu");
  revalidatePath("/");
  revalidatePath("/dashboard/owner/premium-cakes");
  return { success: true };
}

// ---------- Phone alerts (ntfy) ----------

export async function sendTestAlertAction(): Promise<ActionState> {
  const { supabase } = await requireOwnerClient();
  const { error } = await supabase.rpc("owner_send_test_alert");
  if (error) return { error: error.message };
  return { success: true };
}

export async function updateAlertSettingsAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase } = await requireOwnerClient();
  const enabled = formData.get("enabled") === "on";
  const siteUrl = String(formData.get("siteUrl") ?? "").trim().replace(/\/+$/, "");
  if (!/^https?:\/\/[^\s]+$/.test(siteUrl)) return { error: "Enter the website address, e.g. https://cakehousekmp.in" };
  const { error } = await supabase
    .from("shop_alert_settings")
    .update({ enabled, site_url: siteUrl, updated_at: new Date().toISOString() })
    .eq("id", 1);
  if (error) return { error: error.message };
  revalidatePath("/dashboard/owner/alerts");
  return { success: true };
}

export async function regenerateAlertTopicAction(): Promise<ActionState> {
  const { supabase } = await requireOwnerClient();
  const topic = `cakehouse-${crypto.randomUUID().replace(/-/g, "")}`;
  const { error } = await supabase
    .from("shop_alert_settings")
    .update({ ntfy_topic: topic, updated_at: new Date().toISOString() })
    .eq("id", 1);
  if (error) return { error: error.message };
  revalidatePath("/dashboard/owner/alerts");
  return { success: true };
}

// ---------- WhatsApp messages (n8n) ----------

export async function updateWhatsAppSettingsAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase } = await requireOwnerClient();
  const enabled = formData.get("whatsappEnabled") === "on";
  const url = String(formData.get("webhookUrl") ?? "").trim();
  if (url && !/^https:\/\/[^\s]+$/.test(url)) return { error: "The n8n webhook URL must start with https://" };
  if (enabled && !url) return { error: "Paste your n8n webhook URL before switching WhatsApp messages on." };
  const { error } = await supabase
    .from("shop_alert_settings")
    .update({ n8n_webhook_url: url || null, whatsapp_enabled: enabled, updated_at: new Date().toISOString() })
    .eq("id", 1);
  if (error) return { error: error.message };
  revalidatePath("/dashboard/owner/alerts");
  return { success: true };
}

export async function sendTestWhatsAppAction(phone: string): Promise<ActionState> {
  const { supabase } = await requireOwnerClient();
  const { data, error } = await supabase.rpc("owner_send_test_whatsapp", { p_phone: phone });
  if (error) return { error: error.message };
  if (!data) return { error: "Save your n8n webhook URL first." };
  return { success: true };
}

// ---------- Delivery charges ----------

function parseCharge(raw: FormDataEntryValue | null): number | null {
  const n = Number(String(raw ?? "").trim());
  if (!Number.isFinite(n) || n < 0 || n > 2000) return null;
  return Math.round(n * 100) / 100;
}

function revalidateDelivery() {
  revalidatePath("/dashboard/owner/delivery");
}

export async function saveDeliveryLocationAction(
  locationId: string | null,
  _prev: ActionState,
  formData: FormData
): Promise<ActionState> {
  const { supabase } = await requireOwnerClient();
  const name = cleanText(formData.get("name"), 60);
  const aliases = cleanText(formData.get("aliases"), 300)
    .split(",")
    .map((a) => a.trim().toLowerCase())
    .filter((a) => a.length >= 3)
    .slice(0, 10);
  const charge = parseCharge(formData.get("charge"));
  const isActive = formData.get("isActive") === "on";

  if (name.length < 3) return { error: "Enter the location name (at least 3 letters)." };
  if (charge == null) return { error: "Enter a charge between ₹0 and ₹2000." };

  const row = { name, aliases, charge, is_active: isActive, updated_at: new Date().toISOString() };
  const { error } = locationId
    ? await supabase.from("delivery_locations").update(row).eq("id", locationId)
    : await supabase.from("delivery_locations").insert({ ...row, sort_order: 100 });
  if (error) {
    return { error: /duplicate|unique/i.test(error.message) ? "That location already exists." : error.message };
  }

  await logActivity(`${locationId ? "Updated" : "Added"} delivery charge: ${name} ₹${charge}`, "delivery_location", locationId ?? undefined);
  revalidateDelivery();
  return { success: true };
}

export async function deleteDeliveryLocationAction(locationId: string) {
  const { supabase } = await requireOwnerClient();
  await supabase.from("delivery_locations").delete().eq("id", locationId);
  await logActivity("Removed delivery location", "delivery_location", locationId);
  revalidateDelivery();
}

export async function updateDefaultDeliveryChargeAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase } = await requireOwnerClient();
  const charge = parseCharge(formData.get("defaultCharge"));
  if (charge == null) return { error: "Enter a charge between ₹0 and ₹2000." };
  const { error } = await supabase
    .from("delivery_settings")
    .update({ default_charge: charge, updated_at: new Date().toISOString() })
    .eq("id", 1);
  if (error) return { error: error.message };
  await logActivity(`Set default delivery charge to ₹${charge}`, "delivery_settings");
  revalidateDelivery();
  return { success: true };
}
