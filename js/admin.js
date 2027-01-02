/* Admin page: log in, see bookings, and add, edit and delete tours.
   The database rules (supabase/*.sql) decide who may see and change things. */
(() => {
    const $ = id => document.getElementById(id);
    const BUCKET = "tour-photos";
    // [form field, database column]
    const FIELDS = [
        ["title", "title"], ["price", "price"], ["duration", "duration"],
        ["category", "category"], ["summary", "summary"], ["description", "description"],
        ["itinerary", "itinerary"], ["included", "included"],
        ["notIncluded", "not_included"], ["badge", "badge"]
    ];
    let db;
    let tours = [];
    let bookings = [];
    let editing = null;

    function show(view) {
        ["setup", "loginForm", "bookingsView", "addForm", "listView", "tourForm"].forEach(id => { $(id).hidden = id !== view; });
        $("tabs").hidden = view !== "bookingsView" && view !== "listView";
        $("bookingsTab").classList.toggle("secondary", view !== "bookingsView");
        $("toursTab").classList.toggle("secondary", view !== "listView");
        window.scrollTo(0, 0);
    }

    function say(text, isError = false) {
        $("message").textContent = text || "";
        $("message").hidden = !text;
        $("message").classList.toggle("error", isError);
    }

    function showLogin(error) {
        $("logout").hidden = true;
        show("loginForm");
        say(error, true);
    }

    async function start() {
        const { data } = await db.auth.getSession();
        if (!data.session) return showLogin();

        const { data: isAdmin, error } = await db.rpc("is_admin");
        if (error) return showLogin("Could not check your account: " + error.message);
        if (!isAdmin) {
            await db.auth.signOut();
            return showLogin("This account is not an admin.");
        }
        $("logout").hidden = false;
        await loadBookings();
    }

    async function loadBookings(notice) {
        show("bookingsView");
        say("Loading…");
        const { data, error } = await db.from("bookings").select("*").order("created_at", { ascending: false });
        if (error) {
            $("bookingList").replaceChildren();
            const missing = ["42P01", "PGRST205"].includes(error.code);
            return say(missing
                ? "Bookings are not set up yet. Run supabase/bookings.sql in Supabase > SQL Editor."
                : "Could not load bookings: " + error.message, true);
        }
        bookings = data;
        const fresh = data.filter(booking => booking.status === "new").length;
        $("bookingsTab").textContent = fresh ? `Bookings (${fresh} new)` : "Bookings";
        $("bookingList").replaceChildren(...(data.length
            ? data.map(bookingRow)
            : [element("p", { className: "panel", textContent: "No bookings yet." })]));
        say(notice);
    }

    function bookingRow(booking) {
        const row = element("article", { className: "panel booking" });
        const date = booking.tour_date
            ? new Date(booking.tour_date + "T00:00:00").toLocaleDateString("en-GB",
                { weekday: "short", day: "numeric", month: "short", year: "numeric" })
            : "";
        const sent = new Date(booking.created_at).toLocaleString("en-GB",
            { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
        const heading = element("div");
        heading.append(element("strong", { textContent: booking.name }));
        if (booking.status === "new") heading.append(element("span", { className: "new", textContent: "New" }));
        const guests = !booking.guests ? "" : booking.guests >= 6 ? "6+ guests"
            : booking.guests === 1 ? "1 guest" : `${booking.guests} guests`;

        // wa.me needs the country code, so a local 09… or 07… number gets 251
        const number = booking.phone.replace(/\D/g, "").replace(/^00/, "").replace(/^0(?=[79]\d{8}$)/, "251");
        const greeting = `Hello ${booking.name}, this is Discover Addis Tour about your booking: ${booking.tour}${date ? " on " + date : ""}.`;

        const actions = element("div", { className: "actions" });
        actions.append(element("a", {
            href: `https://wa.me/${number}?text=${encodeURIComponent(greeting)}`,
            target: "_blank", rel: "noopener", textContent: "WhatsApp"
        }));
        // A confirmed booking has no Delete button, and the database refuses to delete it
        if (booking.status === "new") {
            actions.append(
                element("button", { type: "button", className: "secondary", textContent: "Confirm", onclick: () => confirmBooking(booking) }),
                element("button", { type: "button", className: "danger", textContent: "Delete", onclick: () => removeBooking(booking) })
            );
        }

        const lines = [
            booking.tour,
            [date, guests, booking.price].filter(Boolean).join(" · "),
            booking.phone,
            booking.email
        ].filter(Boolean).map(text => element("div", { textContent: text }));

        row.append(heading, ...lines);
        if (booking.message) row.append(element("div", { className: "note", textContent: booking.message }));
        row.append(
            element("div", { className: "hint", textContent: `Sent ${sent}${booking.status === "confirmed" ? " · Confirmed" : ""}` }),
            actions
        );
        return row;
    }

    // Saves every booking to a spreadsheet file on this phone
    function downloadCopy() {
        if (!bookings.length) return say("There are no bookings to download yet.");
        const columns = ["created_at", "status", "name", "phone", "email", "tour", "tour_date", "guests", "price", "message"];
        const titles = ["Sent", "Status", "Name", "Phone", "Email", "Tour", "Date", "Guests", "Price", "Note"];
        // A leading tab stops spreadsheet apps from running a visitor's text as a formula
        const cell = value => `"${String(value ?? "").replace(/^[=+\-@]/, "\t$&").replace(/"/g, '""')}"`;
        const text = "\uFEFF" + [titles, ...bookings.map(booking => columns.map(column => booking[column]))]
            .map(line => line.map(cell).join(",")).join("\r\n");
        const link = element("a", {
            href: URL.createObjectURL(new Blob([text], { type: "text/csv" })),
            download: `bookings-${new Date().toISOString().slice(0, 10)}.csv`
        });
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    }

    function openAddForm() {
        $("addForm").reset();
        say();
        show("addForm");
        db.from("tours").select("title").order("sort_order").then(({ data }) => {
            $("tourNames").replaceChildren(...(data || []).map(tour => element("option", { value: tour.title })));
        });
    }

    // For requests that arrive by phone call or WhatsApp chat
    async function addBooking(event) {
        event.preventDefault();
        const booking = {
            name: $("addName").value.trim(),
            phone: $("addPhone").value.trim(),
            tour: $("addTour").value.trim(),
            tour_date: $("addDate").value || null,
            guests: Number($("addGuests").value) || null
        };
        const note = $("addNote").value.trim();
        if (note) booking.message = note;

        $("addSave").disabled = true;
        say("Saving…");
        const { error } = await db.from("bookings").insert(booking);
        $("addSave").disabled = false;
        if (error) return say("Not saved: " + error.message, true);
        await loadBookings("Booking added.");
    }

    async function confirmBooking(booking) {
        if (!confirm(`Confirm the booking from ${booking.name}? Confirmed bookings are kept and cannot be deleted.`)) return;
        const { data, error } = await db.from("bookings").update({ status: "confirmed" }).eq("id", booking.id).select();
        if (error || !data.length) {
            return say("Not saved: " + (error ? error.message : "log out, log in and try again."), true);
        }
        await loadBookings("Booking confirmed. Tap WhatsApp to tell the customer.");
    }

    async function removeBooking(booking) {
        if (!confirm(`Delete the booking from ${booking.name}? This cannot be undone.`)) return;
        const { data, error } = await db.from("bookings").delete().eq("id", booking.id).select();
        if (error || !data.length) {
            return say("Not deleted: " + (error ? error.message : "tap Refresh and try again."), true);
        }
        await loadBookings("Booking deleted.");
    }

    async function loadList(notice) {
        const { data, error } = await db.from("tours").select("*").order("sort_order").order("id");
        if (error) return say("Could not load tours: " + error.message, true);
        tours = data;
        $("tourList").replaceChildren(...tours.map(tourRow));
        show("listView");
        say(notice);
    }

    function element(tag, properties) {
        return Object.assign(document.createElement(tag), properties);
    }

    function tourRow(tour) {
        const row = element("article", { className: "panel tour" });
        const text = element("div");
        text.append(
            element("strong", { textContent: tour.title }),
            element("div", {
                className: "hint",
                textContent: `$${Number(tour.price)} · ${tour.duration}${tour.visible ? "" : " · Hidden"}`
            })
        );
        const actions = element("div", { className: "actions" });
        actions.append(
            element("button", { type: "button", className: "secondary", textContent: "Edit", onclick: () => openForm(tour) }),
            element("button", { type: "button", className: "danger", textContent: "Delete", onclick: () => removeTour(tour) })
        );
        row.append(element("img", { src: tour.image_url || "images/logo.png", alt: "" }), text, actions);
        return row;
    }

    function setPreview(source) {
        $("preview").hidden = !source;
        if (source) $("preview").src = source;
    }

    function openForm(tour) {
        editing = tour || null;
        $("tourForm").reset();
        $("more").open = false;
        $("formTitle").textContent = editing ? "Edit tour" : "Add new tour";
        if (editing) {
            FIELDS.forEach(([id, column]) => { $(id).value = editing[column]; });
            $("visible").checked = editing.visible;
        }
        setPreview(editing && editing.image_url);
        say();
        show("tourForm");
    }

    // Phone photos are large. Make them smaller before upload to save data.
    async function shrinkPhoto(file) {
        const source = URL.createObjectURL(file);
        try {
            const image = new Image();
            image.src = source;
            await image.decode().catch(() => {
                throw new Error("this photo cannot be read. Use a JPG or PNG.");
            });
            const scale = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight));
            const canvas = element("canvas", {
                width: Math.round(image.naturalWidth * scale),
                height: Math.round(image.naturalHeight * scale)
            });
            const paint = canvas.getContext("2d");
            paint.fillStyle = "#fff";
            paint.fillRect(0, 0, canvas.width, canvas.height);
            paint.drawImage(image, 0, 0, canvas.width, canvas.height);
            const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", 0.82));
            if (!blob) throw new Error("the photo is too big for this phone.");
            return blob;
        } finally {
            URL.revokeObjectURL(source);
        }
    }

    async function uploadPhoto(file) {
        const blob = await shrinkPhoto(file);
        const name = Date.now() + "-" + Math.random().toString(36).slice(2, 8) + ".jpg";
        const { error } = await db.storage.from(BUCKET)
            .upload(name, blob, { contentType: "image/jpeg", cacheControl: "31536000" });
        if (error) throw error;
        return { name, url: db.storage.from(BUCKET).getPublicUrl(name).data.publicUrl };
    }

    // Only photos uploaded here are removed; the ones in images/ stay.
    async function removePhoto(url) {
        const marker = `/storage/v1/object/public/${BUCKET}/`;
        if (url && url.includes(marker)) {
            await db.storage.from(BUCKET).remove([url.split(marker)[1]]);
        }
    }

    // The short name used in the page address, e.g. tour-details.html?tour=harar-walk
    function makeSlug(title) {
        const base = title.toLowerCase().normalize("NFKD")
            .replace(/[\u0300-\u036f]/g, "")
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-+|-+$/g, "") || "tour";
        let slug = base;
        for (let n = 2; tours.some(tour => tour.slug === slug); n++) slug = base + "-" + n;
        return slug;
    }

    async function saveTour(event) {
        event.preventDefault();
        const file = $("photo").files[0];
        if (!editing && !file) return say("Please choose a photo.", true);

        $("saveButton").disabled = true;
        say("Saving…");
        let uploaded = null;
        try {
            const values = {};
            FIELDS.forEach(([id, column]) => { values[column] = $(id).value.trim(); });
            values.price = Number(values.price);
            values.visible = $("visible").checked;
            if (file) {
                uploaded = await uploadPhoto(file);
                values.image_url = uploaded.url;
            }

            let result;
            if (editing) {
                result = await db.from("tours").update(values).eq("id", editing.id).select();
            } else {
                values.slug = makeSlug(values.title);
                values.sort_order = Math.max(0, ...tours.map(tour => tour.sort_order)) + 1;
                result = await db.from("tours").insert(values).select();
            }
            if (result.error) throw result.error;
            if (!result.data.length) throw new Error("log out, log in and try again.");

            if (uploaded && editing) await removePhoto(editing.image_url);
            uploaded = null;
            await loadList("Saved. The website is updated.");
        } catch (error) {
            if (uploaded) await db.storage.from(BUCKET).remove([uploaded.name]);
            say("Not saved: " + error.message, true);
        } finally {
            $("saveButton").disabled = false;
        }
    }

    async function removeTour(tour) {
        const sure = confirm(
            `Delete "${tour.title}"? This cannot be undone.\n` +
            `To only hide it, press Cancel, then Edit and untick "Show on website".`
        );
        if (!sure) return;
        const { data, error } = await db.from("tours").delete().eq("id", tour.id).select();
        if (error || !data.length) {
            return say("Not deleted: " + (error ? error.message : "log out, log in and try again."), true);
        }
        await removePhoto(tour.image_url);
        await loadList("Tour deleted.");
    }

    async function logIn(event) {
        event.preventDefault();
        $("loginButton").disabled = true;
        say("Logging in…");
        const { error } = await db.auth.signInWithPassword({
            email: $("email").value.trim(),
            password: $("password").value
        });
        if (error) {
            say("Could not log in: " + error.message, true);
        } else {
            $("loginForm").reset();
            await start();
        }
        $("loginButton").disabled = false;
    }

    const config = window.DAT_CONFIG || {};
    if (!config.supabaseUrl || !config.supabaseKey) return show("setup");
    if (!window.supabase) return say("The page did not load fully. Check your internet and refresh.", true);
    db = window.supabase.createClient(config.supabaseUrl, config.supabaseKey);

    $("loginForm").addEventListener("submit", logIn);
    $("bookingsTab").addEventListener("click", () => loadBookings());
    $("refreshButton").addEventListener("click", () => loadBookings());
    $("downloadButton").addEventListener("click", downloadCopy);
    $("addRequestButton").addEventListener("click", openAddForm);
    $("addForm").addEventListener("submit", addBooking);
    $("addCancel").addEventListener("click", () => { say(); show("bookingsView"); });
    $("toursTab").addEventListener("click", () => { say(); loadList(); });
    $("tourForm").addEventListener("submit", saveTour);
    $("addButton").addEventListener("click", () => openForm());
    $("cancelButton").addEventListener("click", () => { say(); show("listView"); });
    $("logout").addEventListener("click", async () => { await db.auth.signOut(); showLogin(); });
    $("photo").addEventListener("change", () => {
        const file = $("photo").files[0];
        setPreview(file ? URL.createObjectURL(file) : editing && editing.image_url);
        say();
    });
    start();
})();
