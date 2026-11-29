export function installDialogs() {
  for (const button of document.querySelectorAll<HTMLButtonElement>(
    "[data-close-dialog]",
  ))
    button.addEventListener("click", () => button.closest("dialog")?.close());
  for (const dialog of document.querySelectorAll("dialog"))
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) {
        const box = dialog.getBoundingClientRect();
        if (
          event.clientX < box.left ||
          event.clientX > box.right ||
          event.clientY < box.top ||
          event.clientY > box.bottom
        )
          dialog.close();
      }
    });
}
let toastTimer: ReturnType<typeof setTimeout> | undefined;
export function toast(message: string) {
  const node = document.getElementById("toast");
  if (!node) return;
  clearTimeout(toastTimer);
  node.textContent = message;
  node.hidden = false;
  toastTimer = setTimeout(() => {
    node.hidden = true;
  }, 3500);
}
export function confirmAction(message: string): Promise<boolean> {
  const dialog = document.getElementById("confirm-dialog") as HTMLDialogElement;
  const text = document.getElementById("confirm-message");
  if (text) text.textContent = message;
  return new Promise((resolve) => {
    const yes = document.getElementById("confirm-yes");
    const no = document.getElementById("confirm-no");
    const approve = () => {
      dialog.returnValue = "yes";
      dialog.close();
    };
    const deny = () => {
      dialog.returnValue = "no";
      dialog.close();
    };
    yes?.addEventListener("click", approve);
    no?.addEventListener("click", deny);
    dialog.addEventListener(
      "close",
      () => {
        yes?.removeEventListener("click", approve);
        no?.removeEventListener("click", deny);
        resolve(dialog.returnValue === "yes");
      },
      { once: true },
    );
    dialog.returnValue = "";
    dialog.showModal();
  });
}
