/* Shows the tours from the database. If it is not set up or cannot be
   reached, each page keeps the tours already written in it. */
window.DAT = (() => {
    const CATEGORIES = { city: "City", culture: "Culture", food: "Food", nature: "Nature" };
    // Small icon label on the tour list, for the first tours. New tours show "Private".
    const LABELS = {
        coffee: ["fa-mug-hot", "Coffee"], culture: ["fa-landmark", "Culture"],
        "lake-tana": ["fa-water", "Nature"], simien: ["fa-mountain", "Hiking"],
        food: ["fa-utensils", "Food"], lalibela: ["fa-church", "Heritage"],
        mercato: ["fa-shop", "Shopping"]
    };

    function escape(text) {
        return String(text).replace(/[&<>"']/g, c =>
            ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
    }

    function price(value) {
        const number = Number(value);
        return "$" + (Number.isInteger(number) ? number : number.toFixed(2));
    }

    // Returns the list of tours, or null to keep what is on the page
    async function loadTours() {
        const { supabaseUrl, supabaseKey } = window.DAT_CONFIG || {};
        if (!supabaseUrl || !supabaseKey) return null;

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 6000);
        try {
            const response = await fetch(
                supabaseUrl.replace(/\/+$/, "") +
                    "/rest/v1/tours?select=*&visible=is.true&order=sort_order,id",
                { headers: { apikey: supabaseKey }, signal: controller.signal }
            );
            if (!response.ok) return null;
            const tours = await response.json();
            return Array.isArray(tours) && tours.length ? tours : null;
        } catch {
            return null;
        } finally {
            clearTimeout(timer);
        }
    }

    // Keeps a copy of a booking request for the admin page
    function saveBooking(booking) {
        const { supabaseUrl, supabaseKey } = window.DAT_CONFIG || {};
        if (!supabaseUrl || !supabaseKey) return Promise.resolve();
        const send = keepalive => fetch(supabaseUrl.replace(/\/+$/, "") + "/rest/v1/bookings", {
            method: "POST",
            keepalive,
            headers: { apikey: supabaseKey, "Content-Type": "application/json", Prefer: "return=minimal" },
            body: JSON.stringify(booking)
        });
        // keepalive lets it finish if the page closes; retry without it for browsers that refuse
        return send(true).catch(() => send(false)).catch(() => {});
    }

    // For forms that leave the page: save first, but never keep the visitor waiting long
    let leaving = false;
    function saveThenGo(booking, url) {
        if (leaving) return;
        leaving = true;
        const limit = new Promise(resolve => setTimeout(resolve, 1500));
        Promise.race([saveBooking(booking), limit]).then(() => {
            leaving = false;
            window.location.href = url;
        });
    }

    const link = tour => "tour-details.html?tour=" + encodeURIComponent(tour.slug);

    // Card used on the home page
    const homeCard = tour => `
        <article class="pack-card">
            <a href="${link(tour)}">
                <img src="${escape(tour.image_url)}" alt="${escape(tour.title)}" loading="lazy">
            </a>
            <div class="pack-body">
                <small>${CATEGORIES[tour.category] || ""} · ${escape(tour.duration)}</small>
                <h3>${escape(tour.title)}</h3>
                <p>Price from <strong>${price(tour.price)}</strong></p>
                <a class="pack-book" href="${link(tour)}">Book Now</a>
            </div>
        </article>`;

    // Card used on the tours page
    const listCard = tour => {
        const [icon, label] = LABELS[tour.slug] || ["fa-user-group", "Private"];
        return `
        <article class="tour-page-card show" data-category="${escape(tour.category)}">
            <div class="tour-page-image">
                <img src="${escape(tour.image_url)}" alt="${escape(tour.title)}" loading="lazy">
                ${tour.badge ? `<span class="tour-page-badge">${escape(tour.badge)}</span>` : ""}
                <button class="tour-page-wishlist" aria-label="Add to wishlist">
                    <i class="fa-regular fa-heart"></i>
                </button>
            </div>
            <div class="tour-page-content">
                <div class="tour-page-meta">
                    <span><i class="fa-regular fa-clock"></i> ${escape(tour.duration)}</span>
                    <span><i class="fa-solid ${icon}"></i> ${label}</span>
                </div>
                <h3>${escape(tour.title)}</h3>
                <p>${escape(tour.summary)}</p>
                <div class="tour-page-bottom">
                    <div class="tour-price">
                        <small>Starting from</small>
                        <strong>${price(tour.price)}</strong>
                    </div>
                    <a href="${link(tour)}" class="tour-details-btn">
                        View Details <i class="fa-solid fa-arrow-right"></i>
                    </a>
                </div>
            </div>
        </article>`;
    };

    document.addEventListener("DOMContentLoaded", async () => {
        const grid = document.querySelector(".pack-grid, .tours-grid-page");
        if (!grid) return;
        const tours = await loadTours();
        if (!tours) return;
        const card = grid.classList.contains("pack-grid") ? homeCard : listCard;
        grid.innerHTML = tours.map(card).join("");
        // Keep the filter the visitor already chose
        const filter = document.querySelector(".filter-btn.active");
        if (filter) filter.click();
    });

    return { loadTours, saveBooking, saveThenGo, price, escape };
})();
