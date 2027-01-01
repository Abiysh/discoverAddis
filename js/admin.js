/* Admin page: log in, then add, edit and delete tours.
   The database rules (supabase/setup.sql) decide who may change things. */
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
    let editing = null;

    function show(view) {
        ["setup", "loginForm", "listView", "tourForm"].forEach(id => { $(id).hidden = id !== view; });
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
        await loadList();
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
