# Event guest APIs for frontend integration

Call **one checkout endpoint (1 or 2)** and **one payment endpoint (3 or 4)** per booking. Use the existing sign-in flow for each screen. For POST requests, send JSON with `Content-Type: application/json` and the user’s Bearer token. Replace URL placeholders and example UUIDs with current values. The date must belong to the selected event.

The examples show a buyer with a MEN profile purchasing two MEN tickets. Enter only the additional person. Keep the original request in frontend state and reuse its `tickets` array and optional `couponCode` at payment. The response field `ticketGuests` is for display only.

- Use one row per ticket type. Each MEN, WOMEN or OTHER ticket covers one person. Each COUPLE ticket covers two. Reserve exactly one seat across the order for the signed-in buyer. Two couple tickets require three additional guests.
- Require `fullName` and `gender` for each additional person. Match individual ticket categories to gender. Optional fields are shown below. Omit unused fields. Age must be an integer from 18 to 120. The backend assigns `isPrimaryGuest`.
- Both payment endpoints accept up to 10 tickets, subject to the event limit. Keep COUPLE tickets separate from individual tickets.

## 1. Checkout

**POST** `https://dev-api.welvors.com/api/users-event/events/:eventId/checkout/calculate`

**Changed.** Add `guests` inside each ticket row for additional people. Checkout validates guest counts and gender and calculates the quote. No booking is created. For multiple people, display `data.ticketGuests[].guests`. A single individual ticket can omit `guests` and the response may omit `ticketGuests`.

**Request body**

```json
{
  "eventDateId": "5148d98f-e536-42c6-83ae-0cd63dbf7550",
  "tickets": [
    {
      "ticketType": "MEN",
      "quantity": 2,
      "guests": [
        {
          "fullName": "Rahul Patil",
          "gender": "MEN",
          "age": 25,
          "email": "rahul@example.com",
          "phoneNumber": "9876543210",
          "emergencyContactName": "Amit Patil",
          "emergencyContactPhone": "9876543211"
        }
      ]
    }
  ]
}
```

## 2. Checkout alias

**POST** `https://dev-api.welvors.com/api/users/events/:eventId/checkout/calculate`

**Changed.** This alias uses the same guest validation and response as endpoint 1. Use either URL once. Read `data.ticketGuests[].guests` for multiple people.

**Request body**

```json
{
  "eventDateId": "5148d98f-e536-42c6-83ae-0cd63dbf7550",
  "tickets": [
    {
      "ticketType": "MEN",
      "quantity": 2,
      "guests": [
        {
          "fullName": "Rahul Patil",
          "gender": "MEN",
          "age": 25,
          "email": "rahul@example.com",
          "phoneNumber": "9876543210",
          "emergencyContactName": "Amit Patil",
          "emergencyContactPhone": "9876543211"
        }
      ]
    }
  ]
}
```

## 3. Razorpay order

**POST** `https://dev-api.welvors.com/api/payment/create-order`

**Changed.** Reuse the checkout request’s `tickets`, including `guests`. Add `purpose` and `eventId`. The backend saves attendees with their booking tickets. Read `data.eventBookingDetails.tickets[].guests`. Omit `currency` and `amount`.

**Request body**

```json
{
  "purpose": "EVENT_BOOKING",
  "eventId": "f933dfa4-4ed3-423f-ae94-48d58a7549b6",
  "eventDateId": "5148d98f-e536-42c6-83ae-0cd63dbf7550",
  "tickets": [
    {
      "ticketType": "MEN",
      "quantity": 2,
      "guests": [
        {
          "fullName": "Rahul Patil",
          "gender": "MEN",
          "age": 25,
          "email": "rahul@example.com",
          "phoneNumber": "9876543210",
          "emergencyContactName": "Amit Patil",
          "emergencyContactPhone": "9876543211"
        }
      ]
    }
  ]
}
```

## 4. Alternate payment order

**POST** `https://dev-api.welvors.com/api/payments/order-create`

**Changed.** Use this route only if your app already uses the alternate payment flow. Send the same guest input as checkout with `purpose` and `eventId`. Currency defaults to INR. Omit `amount`. Read saved guests at `data.eventBooking.tickets[].guests`.

**Request body**

```json
{
  "purpose": "EVENT_BOOKING",
  "eventId": "f933dfa4-4ed3-423f-ae94-48d58a7549b6",
  "eventDateId": "5148d98f-e536-42c6-83ae-0cd63dbf7550",
  "tickets": [
    {
      "ticketType": "MEN",
      "quantity": 2,
      "guests": [
        {
          "fullName": "Rahul Patil",
          "gender": "MEN",
          "age": 25,
          "email": "rahul@example.com",
          "phoneNumber": "9876543210",
          "emergencyContactName": "Amit Patil",
          "emergencyContactPhone": "9876543211"
        }
      ]
    }
  ]
}
```

## 5. My Tickets

**GET** `https://dev-api.welvors.com/api/users/events/my-tickets?tab=upcoming&page=1&limit=20`

**Changed.** Read `data.items[].ticketGuests[]` on each booking. Each group has `ticketId`, `ticketType` and `guests[]`. Guest details include name, age, gender, primary status, attendance, email, phone and emergency contacts when available. Handle empty arrays for older bookings and missing groups on waitlist rows.

**Request body** — None. Use the URL parameters above.

## 6. Organizer guest list

**GET** `https://dev-api.welvors.com/api/event-partner/organizer-management/:eventId/guests?eventDateId=:eventDateId`

**Changed.** Supply the selected `eventDateId`. Read `data.items[].ticketGuests[].guests`. Show `fullName`, `age`, `gender`, `isPrimaryGuest`, `checkedInAt`, `checkedOutAt` and `isNoShow` per person. Pagination still counts bookings. Use endpoint 8 for individual attendance rows.

**Request body** — None. Use the URL parameters above.

## 7. Organizer guest export

**GET** `https://dev-api.welvors.com/api/event-partner/organizer-management/:eventId/guests/download?eventDateId=:eventDateId&format=csv`

**Changed.** Use `format=csv` or `format=pdf`. Open `data.downloadUrl` before it expires. The file contains one row per saved guest. Bookings without guest records retain a booking-level row.

**Request body** — None. Use the URL parameters above.

## 8. Check-in guests

**GET** `https://dev-api.welvors.com/api/event-partner/organizer-management/events/:eventId/check-in/guests?eventDateId=:eventDateId`

**Existing API, unchanged.** Supply `eventDateId`. Each `data.items[]` entry represents one attendee. Use `guestId` for identity and read `fullName`, `isPrimaryGuest`, `checkedInAt`, `checkedOutAt` and `isNoShow` for display.

**Request body** — None. Use the URL parameters above.

## 9. Check-in summary

**GET** `https://dev-api.welvors.com/api/event-partner/organizer-management/events/:eventId/check-in/summary?eventDateId=:eventDateId`

**Existing API, unchanged.** Supply `eventDateId`. Read `data.totalGuests`, `data.checkedIn`, `data.stillToArrive`, `data.noShow` and `data.checkInPercentage`. These counts use saved guest records.

**Request body** — None. Use the URL parameters above.

## 10. Admin user events

**GET** `https://dev-api.welvors.com/api/admin/users/details/:userId?type=events&page=1&limit=20`

**Changed.** Set `type=events` to load the user’s bookings. Read `data.events[].ticketGuests[]` and display each ticket’s `guests[]` with name, age, gender, primary status and attendance.

**Request body** — None. Use the URL parameters above.
