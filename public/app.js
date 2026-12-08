const menuToggle = document.getElementById("menuToggle");
const nav = document.getElementById("nav");
const form = document.getElementById("appointmentForm");
const message = document.getElementById("formMessage");
const button = document.getElementById("submitButton");
const dateInput = document.getElementById("preferredDate");

document.getElementById("currentYear").textContent = new Date().getFullYear();

function setMinimumDate() {
  const now = new Date();
  dateInput.min = new Date(now.getTime() - now.getTimezoneOffset() * 60000)
    .toISOString().slice(0, 10);
}
setMinimumDate();

menuToggle.addEventListener("click", () => {
  const open = nav.classList.toggle("open");
  menuToggle.setAttribute("aria-expanded", String(open));
  menuToggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
});

nav.querySelectorAll("a").forEach((link) => link.addEventListener("click", () => {
  nav.classList.remove("open");
  menuToggle.setAttribute("aria-expanded", "false");
  menuToggle.setAttribute("aria-label", "Open menu");
}));

document.querySelectorAll("[data-department]").forEach((link) => {
  link.addEventListener("click", () => {
    form.elements.department.value = link.dataset.department;
  });
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  message.textContent = "";
  message.classList.remove("error");
  if (!form.reportValidity()) return;

  const payload = Object.fromEntries(new FormData(form).entries());
  button.disabled = true;
  button.textContent = "Sending request…";

  try {
    const response = await fetch("/api/appointments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    const result = await response.json();
    if (!response.ok || !result.success) {
      throw new Error(result.message || "We could not send your request.");
    }
    message.textContent = result.message + " Reference: " + result.referenceCode;
    form.reset();
    setMinimumDate();
  } catch (error) {
    message.textContent = error.message || "Something went wrong. Please try again.";
    message.classList.add("error");
  } finally {
    button.disabled = false;
    button.innerHTML = 'Send appointment request <span>→</span>';
  }
});