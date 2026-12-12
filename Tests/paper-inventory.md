# Paper inventory

Select **Download fillable PDF** below the introduction. Open it in a PDF reader that supports forms, type a name on one page, select one circle per question and save a copy. Reopen it to check that the name appears on all eight pages and the answers were saved. You can also print the file blank and write a name on each page.

Enter the name separately in the app on the inventory or upload page. The scanner reads only marked circles. Check that the name leaves the answer count unchanged and appears above the results and on both pages of the downloaded results PDF. Save a draft and verify the name after reloading. Save results to a profile, change the name on the main page and confirm that **View saved results** still shows the original name.

Open **Menu → Upload results** or visit `/paper` for the photo scanner. It accepts photos of printed pages, not PDF files. The phone camera button requests a still image on supported devices. File selection supports multiple photos. Scans and corrections stay in memory while you switch views in the same tab. Closing or reloading the tab clears them. Applying the reviewed pages transfers the answers to the regular inventory.

## Testing the installed app

Sign in, open **Menu → Install SHAPE**, and wait for the offline status. Keep SHAPE open and turn on airplane mode. Check the questions, gift guide, blank PDF, scanner, scoring and result download. Close and reopen the app and check that it asks you to reconnect to open your profile.

Keep a second tab open across a deployment. Pull down to refresh the first tab or choose **Menu → Refresh app**. Check that the updated page loads and the second tab keeps its answers. Once the new offline files are ready, check that the updated inventory still works if the signed-in tab loses its connection. API requests always go to the network.

## Updating the inventory

1. Edit the common question text, order, choices and scoring definitions in `pilot-results.js`. The printed number is the position in the order. The form key uses the original item ID.
2. For page breaks or mark positions, edit `paper-layout.mjs`. Coordinates are in points from the top left. Keep the three left answer labels clear of the fourth circle so the mobile preview can split the row.
3. Run `python make-inventory.py` with ReportLab installed. Include `output/pdf/SHAPE-inventory.pdf` in the same change. The Railway build checks its revision, so Python is only needed for regeneration.
4. Run `node Tests/run-paper.mjs` with Poppler's `pdftoppm` on PATH. Run `node Tests/run-weighted-evidence.mjs` and `node build.mjs` after installing the locked dependencies.

Page codes identify the layout revision and page number. A revision change requires fresh printouts. Codes do not identify a participant. Keep one person's pages together and start with a fresh form when switching people.

## Before distributing copies

Print a set single-sided at actual size. Test dark ink, a skipped row, Unsure, Never, two marks and a light partial mark. Use phone photos taken under typical room lighting. Check at least one rotated page, an out-of-order batch, a duplicate and a cropped corner. Compare every proposed answer with the sheets before applying. If marks are missed, use a flatter, better-lit photo and correct the selections. Confirm the rankings match the same responses entered manually.

The automated checks cover rendered forms and simulated perspective. Camera optics, shadows, paper curl, print quality and handwriting still need physical testing.
