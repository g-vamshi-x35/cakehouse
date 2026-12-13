# WhatsApp messages with n8n

The database sends one POST to your n8n webhook for each event:

| `event`           | When                                           |
|-------------------|------------------------------------------------|
| `order_placed`    | A customer places an order (website or app)    |
| `order_cancelled` | An order is cancelled (customer or shop)       |
| `birthday`        | 9:00 AM India time on a customer's birthday     |
| `test`            | Owner presses **Send test**                     |

Every request has the header `X-Cakehouse-Secret` (shown in Owner dashboard → Phone Alerts & WhatsApp).
The JSON body includes `whatsapp_to` (91XXXXXXXXXX), `first_name`, `customer_name`, `order_number`,
`items`, `total`, `advance_amount`, `delivery_when`, `track_url` and a ready-made `message` text.

## Set up (about 30 minutes, once)

1. **WhatsApp Business (Meta)**: in Meta Business → WhatsApp Manager, add the shop's number and note the
   **Phone number ID** and a **permanent access token**.
2. **Message templates**: WhatsApp only lets a business message a customer first with an *approved template*.
   Create these (category *Utility*, except the birthday one, which is *Marketing*), language English:
   - `order_confirmation`: `Hi {{1}}! 🎂 Thank you for your order at Cake House. Order #{{2}}: {{3}}. Total ₹{{4}}. Delivery: {{5}}. Track it here: {{6}}`
   - `order_cancelled`: `Hi {{1}}, your Cake House order #{{2}} has been cancelled. Any payment will be refunded. Questions? Reply here.`
   - `birthday_wish`: `Happy Birthday, {{1}}! 🎉🎂 Wishing you a sweet year ahead from all of us at Cake House.`
3. **n8n**: Workflows → Import from file → `cakehouse-whatsapp-workflow.json`.
   - In **Check secret + build WhatsApp message**, paste the secret.
   - In **Send WhatsApp**, replace `PASTE_PHONE_NUMBER_ID`, and add a *Header Auth* credential:
     name `Authorization`, value `Bearer <your access token>`.
   - Activate the workflow and copy its **Production URL**.
4. **Owner dashboard → Phone Alerts & WhatsApp**: paste the Production URL, tick **Send WhatsApp messages**,
   press **Save**, then **Send test** to your own number (uses Meta's built-in `hello_world` template).
