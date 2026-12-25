/* Shared before-and-after comparison for public build pages. */
(function () {
  document.querySelectorAll('[data-compare]').forEach(function(stage) {
    const input = stage.parentElement.querySelector('.la-compare-control input[type="range"]');
    const before = stage.querySelector('[data-compare-before]');
    const handle = stage.querySelector('[data-compare-handle]');
    if (!input || !before || !handle) return;

    function update() {
      const n = Number(input.value);
      before.style.clipPath = 'inset(0 ' + (100 - n) + '% 0 0)';
      stage.style.setProperty('--compare-position', n + '%');
    }
    input.addEventListener('input', update);
    update();

    let activePointer = null, grabOffset = 0;
    function move(event) {
      if (event.pointerId !== activePointer) return;
      const rect = stage.getBoundingClientRect();
      if (!rect.width) return;
      input.value = String(Math.max(0, Math.min(100, Math.round((event.clientX - rect.left - grabOffset) / rect.width * 100))));
      update();
    }
    function stop(event) {
      if (event.pointerId !== activePointer) return;
      activePointer = null;
      if (handle.hasPointerCapture(event.pointerId)) handle.releasePointerCapture(event.pointerId);
    }
    handle.addEventListener('pointerdown', function(event) {
      if (activePointer !== null || !event.isPrimary || event.button !== 0) return;
      const rect = stage.getBoundingClientRect();
      if (!rect.width) return;
      event.preventDefault();
      activePointer = event.pointerId;
      grabOffset = event.clientX - (rect.left + rect.width * Number(input.value) / 100);
      handle.setPointerCapture(event.pointerId);
    });
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', function(event) { move(event); stop(event); });
    handle.addEventListener('pointercancel', stop);
    handle.addEventListener('lostpointercapture', function(event) {
      if (event.pointerId === activePointer) activePointer = null;
    });
  });
})();
