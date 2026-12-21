// Hand-written to mirror supabase/migrations/0001_init.sql.
// Once the project is connected, regenerate with the Supabase CLI/MCP
// (`generate_typescript_types`) and replace this file — the shape should match.

export type UserRole = "customer" | "employee" | "owner" | "delivery";
export type OrderStatus =
  | "pending"
  | "confirmed"
  | "baking"
  | "ready"
  | "out_for_delivery"
  | "delivered"
  | "cancelled";
export type PaymentStatus = "unpaid" | "advance_pending" | "advance_paid" | "paid_full" | "refunded";
export type PaymentMethod = "razorpay" | "phonepe" | "qr_manual" | "cod";
export type RequestStatus = "pending" | "quoted" | "approved" | "rejected" | "converted";

type TableDef<Row, Insert, Update = Partial<Insert>> = {
  Row: Row;
  Insert: Insert;
  Update: Update;
  Relationships: [];
};

export interface Database {
  public: {
    Tables: {
      profiles: TableDef<
        {
          id: string;
          role: UserRole;
          full_name: string | null;
          phone: string | null;
          avatar_url: string | null;
          birthday: string | null;
          is_online: boolean;
          created_at: string;
        },
        {
          id: string;
          role?: UserRole;
          full_name?: string | null;
          phone?: string | null;
          avatar_url?: string | null;
          birthday?: string | null;
          is_online?: boolean;
        }
      >;
      categories: TableDef<
        { id: string; slug: string; name: string; sort_order: number; created_at: string },
        { id?: string; slug: string; name: string; sort_order?: number }
      >;
      products: TableDef<
        {
          id: string;
          slug: string;
          sku: string | null;
          name: string;
          category_id: string | null;
          description: string | null;
          ingredients: string | null;
          price_500: number | null;
          price_1000: number | null;
          base_price: number | null;
          note: string | null;
          is_customizable: boolean;
          is_featured: boolean;
          is_active: boolean;
          avg_rating: number;
          review_count: number;
          created_at: string;
          updated_at: string;
        },
        {
          id?: string;
          slug: string;
          sku?: string | null;
          name: string;
          category_id?: string | null;
          description?: string | null;
          ingredients?: string | null;
          price_500?: number | null;
          price_1000?: number | null;
          base_price?: number | null;
          note?: string | null;
          is_customizable?: boolean;
          is_featured?: boolean;
          is_active?: boolean;
        }
      >;
      product_images: TableDef<
        { id: string; product_id: string; url: string; sort_order: number; alt: string | null },
        { id?: string; product_id: string; url: string; sort_order?: number; alt?: string | null }
      >;
      product_flavours: TableDef<
        { id: string; product_id: string; name: string; extra_price: number },
        { id?: string; product_id: string; name: string; extra_price?: number }
      >;
      product_weight_options: TableDef<
        { id: string; product_id: string; label: string; price: number },
        { id?: string; product_id: string; label: string; price: number }
      >;
      addresses: TableDef<
        {
          id: string;
          customer_id: string;
          label: string | null;
          full_address: string;
          city: string | null;
          pincode: string | null;
          is_default: boolean;
          created_at: string;
        },
        {
          id?: string;
          customer_id: string;
          label?: string | null;
          full_address: string;
          city?: string | null;
          pincode?: string | null;
          is_default?: boolean;
        }
      >;
      coupons: TableDef<
        {
          id: string;
          code: string;
          discount_type: "percent" | "flat";
          discount_value: number;
          min_order_amount: number;
          max_uses: number | null;
          used_count: number;
          active: boolean;
          expires_at: string | null;
          created_at: string;
        },
        {
          id?: string;
          code: string;
          discount_type: "percent" | "flat";
          discount_value: number;
          min_order_amount?: number;
          max_uses?: number | null;
          active?: boolean;
          expires_at?: string | null;
        }
      >;
      orders: TableDef<
        {
          id: string;
          order_number: string;
          customer_id: string | null;
          customer_name: string;
          customer_phone: string;
          customer_email: string | null;
          delivery_address: string;
          delivery_instructions: string | null;
          event_date: string | null;
          event_time: string | null;
          subtotal: number;
          discount: number;
          coupon_id: string | null;
          total: number;
          advance_amount: number;
          payment_method: PaymentMethod;
          payment_status: PaymentStatus;
          order_status: OrderStatus;
          assigned_employee_id: string | null;
          assigned_delivery_id: string | null;
          delivery_charge: number;
          delivery_distance_km: number | null;
          delivery_lat: number | null;
          delivery_lng: number | null;
          delivery_rating: number | null;
          delivery_notes: string | null;
          cash_collected: boolean;
          notes: string | null;
          created_at: string;
          updated_at: string;
        },
        {
          id?: string;
          order_number?: string;
          customer_id?: string | null;
          customer_name: string;
          customer_phone: string;
          customer_email?: string | null;
          delivery_address: string;
          delivery_instructions?: string | null;
          event_date?: string | null;
          event_time?: string | null;
          subtotal: number;
          discount?: number;
          coupon_id?: string | null;
          total: number;
          advance_amount?: number;
          payment_method?: PaymentMethod;
          payment_status?: PaymentStatus;
          order_status?: OrderStatus;
          assigned_employee_id?: string | null;
          assigned_delivery_id?: string | null;
          delivery_charge?: number;
          delivery_distance_km?: number | null;
          delivery_lat?: number | null;
          delivery_lng?: number | null;
          delivery_rating?: number | null;
          delivery_notes?: string | null;
          cash_collected?: boolean;
          notes?: string | null;
          updated_at?: string;
        }
      >;
      order_items: TableDef<
        {
          id: string;
          order_id: string;
          product_id: string | null;
          product_name: string;
          weight_label: string | null;
          flavour: string | null;
          custom_message: string | null;
          quantity: number;
          unit_price: number;
          line_total: number;
        },
        {
          id?: string;
          order_id: string;
          product_id?: string | null;
          product_name: string;
          weight_label?: string | null;
          flavour?: string | null;
          custom_message?: string | null;
          quantity?: number;
          unit_price: number;
          line_total: number;
        }
      >;
      payments: TableDef<
        {
          id: string;
          order_id: string;
          amount: number;
          method: PaymentMethod;
          razorpay_order_id: string | null;
          razorpay_payment_id: string | null;
          razorpay_signature: string | null;
          gateway_order_id: string | null;
          gateway_payment_id: string | null;
          status: string;
          created_at: string;
        },
        {
          id?: string;
          order_id: string;
          amount: number;
          method: PaymentMethod;
          razorpay_order_id?: string | null;
          razorpay_payment_id?: string | null;
          razorpay_signature?: string | null;
          gateway_order_id?: string | null;
          gateway_payment_id?: string | null;
          status?: string;
        }
      >;
      reviews: TableDef<
        {
          id: string;
          product_id: string;
          customer_id: string | null;
          order_id: string | null;
          rating: number;
          comment: string | null;
          guest_name: string | null;
          is_verified: boolean;
          created_at: string;
        },
        {
          id?: string;
          product_id: string;
          customer_id?: string | null;
          order_id?: string | null;
          rating: number;
          comment?: string | null;
          guest_name?: string | null;
          is_verified?: boolean;
        }
      >;
      wishlists: TableDef<
        { id: string; customer_id: string; product_id: string; created_at: string },
        { id?: string; customer_id: string; product_id: string }
      >;
      inventory_items: TableDef<
        {
          id: string;
          name: string;
          unit: string;
          quantity: number;
          low_stock_threshold: number | null;
          updated_at: string;
        },
        {
          id?: string;
          name: string;
          unit?: string;
          quantity?: number;
          low_stock_threshold?: number | null;
          updated_at?: string;
        }
      >;
      notifications: TableDef<
        {
          id: string;
          user_id: string;
          title: string;
          body: string | null;
          type: string;
          is_read: boolean;
          entity_id: string | null;
          created_at: string;
        },
        {
          id?: string;
          user_id: string;
          title: string;
          body?: string | null;
          type?: string;
          is_read?: boolean;
          entity_id?: string | null;
        }
      >;
      custom_cake_requests: TableDef<
        {
          id: string;
          customer_id: string | null;
          customer_name: string;
          customer_phone: string;
          shape: string | null;
          size: string | null;
          layers: number | null;
          flavour: string | null;
          cream_type: string | null;
          theme: string | null;
          inspiration_image_url: string | null;
          photo_paths: string[];
          instructions: string | null;
          event_date: string | null;
          event_time: string | null;
          status: RequestStatus;
          quoted_price: number | null;
          owner_notes: string | null;
          converted_order_id: string | null;
          created_at: string;
        },
        {
          id?: string;
          customer_id?: string | null;
          customer_name: string;
          customer_phone: string;
          shape?: string | null;
          size?: string | null;
          layers?: number | null;
          flavour?: string | null;
          cream_type?: string | null;
          theme?: string | null;
          inspiration_image_url?: string | null;
          photo_paths?: string[];
          instructions?: string | null;
          event_date?: string | null;
          event_time?: string | null;
          status?: RequestStatus;
          quoted_price?: number | null;
          owner_notes?: string | null;
        }
      >;
      contact_messages: TableDef<
        {
          id: string;
          name: string | null;
          email: string | null;
          phone: string | null;
          subject: string | null;
          message: string;
          is_read: boolean;
          created_at: string;
        },
        {
          id?: string;
          name?: string | null;
          email?: string | null;
          phone?: string | null;
          subject?: string | null;
          message: string;
          is_read?: boolean;
        }
      >;
      activity_log: TableDef<
        {
          id: string;
          actor_id: string | null;
          action: string;
          entity_type: string | null;
          entity_id: string | null;
          details: Record<string, unknown> | null;
          created_at: string;
        },
        {
          id?: string;
          actor_id?: string | null;
          action: string;
          entity_type?: string | null;
          entity_id?: string | null;
          details?: Record<string, unknown> | null;
        }
      >;
      banners: TableDef<
        {
          id: string;
          title: string | null;
          subtitle: string | null;
          image_url: string | null;
          link_url: string | null;
          sort_order: number;
          is_active: boolean;
          created_at: string;
        },
        {
          id?: string;
          title?: string | null;
          subtitle?: string | null;
          image_url?: string | null;
          link_url?: string | null;
          sort_order?: number;
          is_active?: boolean;
        }
      >;
      site_settings: TableDef<
        { key: string; value: Record<string, unknown> | null },
        { key: string; value?: Record<string, unknown> | null }
      >;
      shop_alert_settings: TableDef<
        {
          id: number;
          ntfy_topic: string;
          enabled: boolean;
          site_url: string;
          updated_at: string;
          n8n_webhook_url: string | null;
          n8n_secret: string;
          whatsapp_enabled: boolean;
        },
        {
          id?: number;
          ntfy_topic: string;
          enabled?: boolean;
          site_url?: string;
          updated_at?: string;
          n8n_webhook_url?: string | null;
          n8n_secret?: string;
          whatsapp_enabled?: boolean;
        }
      >;
      premium_cakes: TableDef<
        {
          id: string;
          slug: string;
          name: string;
          images: string[];
          price: number | null;
          price_label: string | null;
          is_active: boolean;
          is_available: boolean;
          sort_order: number;
          updated_at: string;
        },
        {
          id?: string;
          slug: string;
          name: string;
          images?: string[];
          price?: number | null;
          price_label?: string | null;
          is_active?: boolean;
          is_available?: boolean;
          sort_order?: number;
          updated_at?: string;
        }
      >;
      delivery_locations: TableDef<
        {
          id: string;
          name: string;
          aliases: string[];
          charge: number;
          is_active: boolean;
          sort_order: number;
          created_at: string;
          updated_at: string;
        },
        {
          id?: string;
          name: string;
          aliases?: string[];
          charge: number;
          is_active?: boolean;
          sort_order?: number;
          updated_at?: string;
        }
      >;
      delivery_settings: TableDef<
        { id: number; default_charge: number; updated_at: string },
        { id?: number; default_charge?: number; updated_at?: string }
      >;
    };
    Views: Record<string, never>;
    Functions: {
      increment_coupon_usage: {
        Args: { coupon_id: string };
        Returns: void;
      };
      place_quick_order: {
        Args: {
          p_product_id: string;
          p_weight_label: string;
          p_flavour: string;
          p_custom_message: string;
          p_qty: number;
          p_customer_name: string;
          p_phone: string;
          p_address: string;
          p_instructions: string;
          p_event_date: string | null;
          p_event_time: string | null;
          p_payment_method: string;
          p_coupon_code: string;
          p_delivery_charge: number;
          p_distance_km: number | null;
          p_lat: number | null;
          p_lng: number | null;
        };
        Returns: { order_id: string; order_number: string; total: number; advance_amount: number }[];
      };
      submit_account_deletion_request: { Args: { p_email: string }; Returns: string };
      request_my_account_deletion: { Args: { p_source?: string }; Returns: string };
      owner_account_deletion_requests: {
        Args: Record<string, never>;
        Returns: {
          id: string;
          email: string;
          source: string;
          status: "pending_verification" | "verified" | "completed" | "rejected";
          requested_at: string;
          verified_at: string | null;
          processed_at: string | null;
          owner_notes: string | null;
          summary: Record<string, unknown> | null;
          verification_sent_at: string | null;
          account_found: boolean;
          account_role: string | null;
          customer_name: string | null;
          customer_phone: string | null;
          active_orders: number;
          total_orders: number;
        }[];
      };
      owner_account_deletion_photo_paths: { Args: { p_request_id: string }; Returns: string[] };
      owner_process_account_deletion: { Args: { p_request_id: string; p_identity_confirmed?: boolean }; Returns: Record<string, unknown> };
      owner_reject_account_deletion: { Args: { p_request_id: string; p_note: string }; Returns: void };
      set_account_deletion_token: { Args: { p_request_id: string; p_token_hash: string }; Returns: boolean };
      verify_account_deletion_token: { Args: { p_token_hash: string }; Returns: string };
      customer_account_exists: { Args: { p_email: string }; Returns: boolean };
      get_delivery_quote: {
        Args: { p_address: string };
        Returns: { charge: number; location: string | null };
      };
      owner_send_test_alert: {
        Args: Record<string, never>;
        Returns: void;
      };
      owner_send_test_whatsapp: {
        Args: { p_phone: string };
        Returns: boolean;
      };
      cancel_my_order: {
        Args: { p_order_id: string; p_reason?: string };
        Returns: void;
      };
      get_order_confirmation: {
        Args: { p_order_id: string };
        Returns: Record<string, unknown> | null;
      };
    };
    Enums: {
      user_role: UserRole;
      order_status: OrderStatus;
      payment_status: PaymentStatus;
      payment_method: PaymentMethod;
      request_status: RequestStatus;
    };
  };
}
