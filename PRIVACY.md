# Munchmetrics Privacy Policy

Effective date: December 10, 2026

Munchmetrics creates a local food spending dashboard and year recap from order
history in your Swiggy and Zomato accounts.

## Information the extension uses

When you open Munchmetrics, it checks whether you are signed in to Swiggy or
Zomato and can read the order history those services make available to your
account. Order records can include restaurant names, items, prices, dates,
times, order identifiers, and other details returned by the provider. If you
add a name for your recap, that name is also stored on your device.

## How information is used and stored

The extension processes order records in your browser to calculate spending,
order counts, restaurants, dishes, and other recap metrics. Order records and
your recap name are stored in Chrome's local extension storage. A generated
recap video is stored in IndexedDB in the extension's browser profile. Only
the latest generated recap video is retained; generating another replaces it.

Munchmetrics does not send order records, your name, or generated videos to a
Munchmetrics server. The extension does not include analytics or advertising.
Your order history can be cleared with **Start over** in the dashboard. To
remove the saved name and video as well, remove Munchmetrics from Chrome and
choose to delete its local data if Chrome asks.

## Services contacted

Munchmetrics sends requests directly to Swiggy and Zomato to check sign-in
status and retrieve your order history. Chrome sends your existing session
cookies with those requests. Munchmetrics does not read or store the cookie
values itself. Swiggy and Zomato process these requests under their own privacy
policies.

The dashboard uses Google Fonts for typefaces. Loading those fonts may send
standard connection information to Google. The recap can be generated and
downloaded without sending order data to Google.

## Changes and contact

This policy may be updated when the extension's data practices change. You can
report a privacy concern through the
[Munchmetrics GitHub repository](https://github.com/jaga3421/munchmetrics-chrome-extension/issues).
