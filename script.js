/* =========================================================
   Body Scent — script.js (ใช้ร่วมกันทุกหน้า)
   ทำงานตาม element ที่พบในหน้านั้นๆ:
   - product.html : #filter-bar, #product-list
   - order.html   : #orderForm, #customerName, #contact, #items, #total, #note
   - admin.html   : #ordersTable tbody
   ========================================================= */

(function () {
  "use strict";

  const APPS_SCRIPT_URL =
    "https://script.google.com/macros/s/AKfycbzfybbVmL6ChjCkicIhK-yjFjeXvVrrWuwrsKoXe3ZYlSB4JH36yph4Ri_LypHSfgbZ/exec";

  const CSV_URL =
    "https://docs.google.com/spreadsheets/d/e/2PACX-1vQ5fpMh5TielsIsFglcNqQ9NLrRdo5MulkY8jpbUtxdqyBx_tUG_VhD4AOKDGxOMVATQzNmMSt5ymDo/pub?gid=0&single=true&output=csv";

  const MOODS = [
    { key: "all", label: "ทั้งหมด" },
    { key: "fresh", label: "Fresh" },
    { key: "sweet", label: "Sweet" },
    { key: "confident", label: "Confident" },
    { key: "romance", label: "Romance" }
  ];

  /* ---------- Helpers ---------- */

  // สร้าง element แบบปลอดภัย (ใช้ textContent ไม่ใช้ innerHTML)
  function el(tag, attrs, ...children) {
    const node = document.createElement(tag);
    Object.entries(attrs || {}).forEach(([k, v]) => node.setAttribute(k, v));
    children.flat().forEach((c) => {
      if (c !== null && c !== undefined && c !== false) node.append(c);
    });
    return node;
  }

  function formatPrice(price) {
    const n = Number(price);
    return (Number.isFinite(n) ? n.toLocaleString("th-TH") : price) + " บาท";
  }

  /* =========================================================
     1) product.html — แสดงการ์ดสินค้า + กรองตาม mood
     ========================================================= */

  function initProducts() {
    const list = document.getElementById("product-list");
    const bar = document.getElementById("filter-bar");
    if (!list || !bar) return;

    list.classList.add("grid", "grid--4");
    Object.assign(bar.style, {
      display: "flex",
      flexWrap: "wrap",
      gap: "0.75rem",
      marginBottom: "3rem"
    });

    let products = [];
    let current = "all";

    // กรองอัตโนมัติจาก ?mood=xxx
    const requested = (new URLSearchParams(location.search).get("mood") || "").toLowerCase();
    if (MOODS.some((m) => m.key === requested)) current = requested;

    function message(text) {
      const note = el("div", { class: "notice" }, text);
      note.style.gridColumn = "1 / -1";
      return note;
    }

    function renderBar() {
      bar.replaceChildren(
        ...MOODS.map((m) => {
          const active = m.key === current;
          const btn = el(
            "button",
            {
              type: "button",
              class: "btn btn--small" + (active ? " btn--accent" : ""),
              "aria-pressed": String(active)
            },
            m.label
          );
          btn.addEventListener("click", () => setMood(m.key));
          return btn;
        })
      );
    }

    function buildCard(p) {
      const sizeText = p.size || (p.type === "roll-on" ? "โรลออน" : "");
      const orderUrl =
        "order.html?item=" + encodeURIComponent(p.name) +
        "&price=" + encodeURIComponent(p.price);

      return el(
        "article",
        { class: "card", "data-mood": p.mood },
        el("div", { class: "card__media" },
          el("img", { src: p.image, alt: p.name, loading: "lazy" })
        ),
        el("div", { class: "card__body" },
          el("h3", { class: "card__title" }, el("span", { class: "mood-dot" }), p.name),
          sizeText ? el("p", { class: "muted", style: "margin-bottom:0.5rem" }, sizeText) : null,
          el("p", { class: "card__price" }, formatPrice(p.price)),
          el("div", { class: "card__actions" },
            el("a", { class: "btn btn--accent btn--small", href: orderUrl }, "สั่งซื้อ")
          )
        )
      );
    }

    function renderList() {
      const shown = current === "all" ? products : products.filter((p) => p.mood === current);
      if (!shown.length) {
        list.replaceChildren(message("ยังไม่มีสินค้าในหมวดนี้"));
        return;
      }
      list.replaceChildren(...shown.map(buildCard));
    }

    function setMood(key) {
      current = key;
      const url = new URL(location.href);
      if (key === "all") url.searchParams.delete("mood");
      else url.searchParams.set("mood", key);
      history.replaceState(null, "", url);
      renderBar();
      renderList();
    }

    renderBar();

    fetch("products.json")
      .then((res) => {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      })
      .then((data) => {
        products = Array.isArray(data) ? data : data.products || [];
        renderList();
      })
      .catch((error) => {
        console.error(error);
        list.replaceChildren(message("ไม่สามารถโหลดรายการสินค้าได้ กรุณาลองใหม่อีกครั้ง"));
      });
  }

  /* =========================================================
     2) order.html — เติมฟอร์มจาก URL + ส่งข้อมูลไป Apps Script
     ========================================================= */

  function initOrder() {
    const form = document.getElementById("orderForm");
    if (!form) return;

    // เติมชื่อสินค้า (#items) และราคา (#total) ทันทีที่โหลดหน้า
    const params = new URLSearchParams(location.search);
    const item = params.get("item");
    const price = params.get("price");
    const itemsEl = document.getElementById("items");
    const totalEl = document.getElementById("total");
    if (item !== null && itemsEl) itemsEl.value = item;
    if (price !== null && totalEl) totalEl.value = price;

    form.addEventListener("submit", (event) => {
      event.preventDefault();

      const val = (id) => {
        const node = document.getElementById(id);
        return node ? node.value.trim() : "";
      };

      const payload = {
        customerName: val("customerName"),
        contact: val("contact"),
        items: val("items"),
        total: val("total"),
        note: val("note")
      };

      const submitBtn = form.querySelector('[type="submit"]');
      if (submitBtn) submitBtn.disabled = true;

      fetch(APPS_SCRIPT_URL, {
        method: "POST",
        body: JSON.stringify(payload)
      })
        .then(() => {
          window.location.href = "thankyou.html";
        })
        .catch((error) => {
          console.error(error);
          alert("เกิดข้อผิดพลาด กรุณาลองใหม่อีกครั้ง");
          if (submitBtn) submitBtn.disabled = false;
        });
    });
  }

  /* =========================================================
     3) admin.html — ดึง CSV จาก Google Sheet แสดงเป็นตาราง
     ========================================================= */

  // parse CSV เอง: รองรับ "ข้อความมี, คอมมา", "" (เครื่องหมายคำพูดซ้อน),
  // ขึ้นบรรทัดใหม่ในช่อง, CRLF และ BOM
  function parseCSV(text) {
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);

    const rows = [];
    let row = [];
    let field = "";
    let inQuotes = false;

    for (let i = 0; i < text.length; i++) {
      const c = text[i];

      if (inQuotes) {
        if (c === '"') {
          if (text[i + 1] === '"') {
            field += '"';
            i++;
          } else {
            inQuotes = false;
          }
        } else {
          field += c;
        }
      } else if (c === '"') {
        inQuotes = true;
      } else if (c === ",") {
        row.push(field);
        field = "";
      } else if (c === "\n" || c === "\r") {
        if (c === "\r" && text[i + 1] === "\n") i++;
        row.push(field);
        rows.push(row);
        row = [];
        field = "";
      } else {
        field += c;
      }
    }

    if (field !== "" || row.length) {
      row.push(field);
      rows.push(row);
    }

    return rows;
  }

  function initAdmin() {
    const tbody = document.querySelector("#ordersTable tbody");
    if (!tbody) return;

    const COLS = 6;

    function messageRow(text) {
      const td = el("td", { colspan: String(COLS), class: "muted" }, text);
      tbody.replaceChildren(el("tr", {}, td));
    }

    messageRow("กำลังโหลดข้อมูล...");

    fetch(CSV_URL)
      .then((res) => {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.text();
      })
      .then((text) => {
        let rows = parseCSV(text).filter((r) => r.some((cell) => cell.trim() !== ""));

        // ถ้าแถวแรกเป็นหัวตาราง (คอลัมน์ A ไม่มีตัวเลข) ให้ข้าม
        if (rows.length && !/\d/.test(rows[0][0])) rows.shift();

        if (!rows.length) {
          messageRow("ยังไม่มีคำสั่งซื้อ");
          return;
        }

        // Sheet ถูกเพิ่มแถวต่อท้ายตามเวลา → กลับลำดับให้ล่าสุดขึ้นก่อน
        rows.reverse();

        tbody.replaceChildren(
          ...rows.map((r) =>
            el("tr", {},
              Array.from({ length: COLS }, (_, i) => el("td", {}, r[i] || ""))
            )
          )
        );
      })
      .catch((error) => {
        console.error(error);
        messageRow("โหลดข้อมูลไม่สำเร็จ กรุณาลองใหม่อีกครั้ง");
      });
  }

  /* ---------- Init ---------- */

  function init() {
    initProducts();
    initOrder();
    initAdmin();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
