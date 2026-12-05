# Care Compass

A calm, accessible medical-record and reminder page. It uses plain HTML, CSS, and JavaScript; there are no packages or build steps.

## Open the app

Open `index.html` in a recent browser, or serve this folder locally. The app works offline after the files are on your device. Profiles, conditions, record details, reminders, and display settings are saved in that browser's local storage. Record attachments are kept in the browser's IndexedDB storage.

## Using the app

- On each page load, choose **I'm a patient** or **I'm a doctor** to open the matching workspace. Use **Switch role** to return to the chooser. This is a local interface choice, not sign-in or identity verification.
- Use the bottom navigation or the side menu to switch between **Home**, **Search**, **Chatbot**, and **Settings**. The side menu also links directly to **Previous conditions** and **Emergency contact**.
- Add, edit, and delete medical records on **Home**. Attach multiple JPG/JPEG or PNG images and PDF files to a record, then view, download, or remove them later. Add or delete previous conditions on **Previous conditions**.
- Search saved records by name, details, or date using **Search**.
- Use **Chatbot** for simple conversation (greetings, check-ins, thanks, and follow-ups), to find saved records and conditions, explicitly save health notes to the active profile (for example, “add this to my records”), or request nearby clinics, hospitals, and pharmacies. It is a rule-based on-device companion, not a connected AI service; chat history is kept only in the open page and is not saved. It does not diagnose or replace professional medical advice.
- Ask the Chatbot to add, remind, schedule, or put a task on your to-do list. It saves the item directly to your list, understands common dates and times (such as “tomorrow at 3 pm”), and asks what to add when the task is missing.
- Ask the Chatbot what documents to bring to a medical visit for a checklist tailored to routine appointments, blood tests, blood pressure checks, or serious concerns; it can also point out recent records saved in your health book. Requirements vary, so confirm with the clinic.
- For serious concerns, the Chatbot advises not delaying care to gather documents and offers a confirmation step before calling the saved emergency contact.
- Use **Doctor** to create patients, edit the selected patient's profile, and add clinical records to the local patient database. Select a saved patient from the dropdown; that patient is also shown in the Patient workspace. Save consultation, diagnosis, lab, prescription, follow-up, or procedure details with optional JPG/JPEG, PNG, or PDF attachments.
- Nearby searches always ask first. If you continue, the browser requests your location; with a Google Places API key configured in `assistant.js`, the approximate location and place category are sent to Google Places. Without a key, location is included only in a Google Maps link and is sent only if you open that link. Your saved records and chat text are not sent. Any key added to client-side code is visible to users; restrict it to your app's referrer and the required Places API, and never use a server key here.
- Record files stay in this browser on this device and are not uploaded to a server. Browser storage is not encrypted by this app; protect the device and browser profile if the files contain sensitive information.
- Add reminders and appointments to the to-do list on **Home**, choose a priority, mark tasks done, or delete them.
- Use **Print** on Home to print or save your profile and medical records from the browser's print dialog.
- Open **Settings** to view account details, edit personal or emergency details, change text size, switch to high contrast, or clear saved data.
- Emergency contact details are shown beside the health companion. Choose **Call emergency contact** and confirm before placing the call.

## Reset data

Open **Settings** and choose **Clear all saved data**, then confirm. This also removes the attached files from this browser. The app restores its sample profile the next time it loads. You can also clear this page's site data in your browser settings.

The app does not send records to a server. Nearby search is an optional Google Maps/Places integration as described above. For safety, do not rely on this page as a substitute for emergency services or professional medical advice.
