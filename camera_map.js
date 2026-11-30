/* Select a recorded camera and locate the live camera on the same diagram. */
(function (global) {
  "use strict";
  const TAU = Math.PI * 2;
  const azimuth = Math.PI / 4, elevation = Math.PI / 7;
  class GalaxyCameraMap {
    constructor(canvas, { onSelect = function () {}, liveMarker = null } = {}) {
      this.canvas = canvas; this.ctx = canvas.getContext("2d"); this.onSelect = onSelect;
      this.points = []; this.projected = []; this.activeId = null;
      this.liveMarker = liveMarker; this.liveCamera = null; this.live = null;
      this.listeners = []; this.press = null; this.lastPick = null;
      this.listen("pointerdown", event => {
        if (!event.isPrimary || event.button !== 0) return;
        this.press = { id: event.pointerId, x: event.clientX, y: event.clientY };
      });
      const cancel = event => { if (this.press?.id === event.pointerId) this.press = null; };
      const moved = event => Math.hypot(event.clientX - this.press.x, event.clientY - this.press.y) > 4;
      this.listen("pointermove", event => { if (this.press?.id === event.pointerId && moved(event)) cancel(event); });
      this.listen("pointerup", event => {
        if (this.press?.id !== event.pointerId) return;
        const clicked = !moved(event); cancel(event);
        if (clicked) {
          const box = canvas.getBoundingClientRect(); this.pick(event.clientX - box.left, event.clientY - box.top);
        }
      });
      this.listen("pointercancel", cancel);
      this.listen("pointerleave", cancel);
      this.resize();
    }
    listen(type, listener) { this.canvas.addEventListener(type, listener); this.listeners.push([type, listener]); }
    setViews(views, center = [0, 0, 0], activeId = null) {
      if (!Array.isArray(center) || center.length !== 3 || !center.every(Number.isFinite)) throw new Error("The camera-map center is invalid");
      this.center = center.slice(); this.points = [];
      for (const view of views || []) {
        const position = view.camera?.position;
        if (!Array.isArray(position) || position.length !== 3 || !position.every(Number.isFinite)) continue;
        const offset = position.map((v, i) => v - center[i]), distance = Math.hypot(...offset);
        if (!(distance > 0)) continue;
        this.points.push({ id: view.id, label: view.label, split: String(view.split || "").toLowerCase(),
          direction: offset.map(v => v / distance), view });
      }
      this.activeId = activeId; this.lastPick = null; this.press = null; this.draw();
    }
    setActive(id) { this.activeId = id; this.draw(); }
    setLiveCamera(camera) {
      this.liveCamera = camera;
      this.updateLiveMarker();
    }
    updateLiveMarker() {
      const camera = this.liveCamera;
      this.live = null;
      if (camera && this.center) {
        const offset = camera.position.map((value, i) => value - this.center[i]);
        const length = Math.hypot(...offset);
        if (length > 0) {
          const radiusRatio = Math.min(1, camera.distance / camera.referenceDistance);
          this.live = { ...this.project(offset.map(value => value / length * radiusRatio)), radiusRatio };
        }
      }
      if (this.liveMarker) {
        this.liveMarker.hidden = !this.live;
        if (this.live) {
          this.liveMarker.style.left = this.live.x + "px";
          this.liveMarker.style.top = this.live.y + "px";
        }
      }
    }
    resize() {
      const box = this.canvas.getBoundingClientRect(), dpr = Math.min(global.devicePixelRatio || 1, 2);
      this.width = Math.max(1, box.width); this.height = Math.max(1, box.height);
      this.canvas.width = Math.round(this.width * dpr); this.canvas.height = Math.round(this.height * dpr);
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0); this.draw();
    }
    project(vector) {
      const ca = Math.cos(azimuth), sa = Math.sin(azimuth), ce = Math.cos(elevation), se = Math.sin(elevation);
      const right = -sa * vector[0] + ca * vector[1];
      const up = -ca * se * vector[0] - sa * se * vector[1] + ce * vector[2];
      const depth = ca * ce * vector[0] + sa * ce * vector[1] + se * vector[2];
      return { x: this.width / 2 + this.radius * right, y: this.height / 2 - this.radius * up, depth };
    }
    drawLine(vectors, color, width = 1) {
      const c = this.ctx; c.beginPath();
      vectors.forEach((v, i) => { const p = this.project(v); if (i) c.lineTo(p.x, p.y); else c.moveTo(p.x, p.y); });
      c.strokeStyle = color; c.lineWidth = width; c.stroke();
    }
    draw() {
      if (!this.ctx || !this.width) return;
      const c = this.ctx, w = this.width, h = this.height;
      this.radius = Math.max(1, Math.min(w, h) * .385);
      c.clearRect(0, 0, w, h); c.fillStyle = "#f8fafb"; c.fillRect(0, 0, w, h);
      c.strokeStyle = "#b9c4cc"; c.lineWidth = 1; c.beginPath(); c.arc(w / 2, h / 2, this.radius, 0, TAU); c.stroke();
      for (let longitude = 0; longitude < TAU - .01; longitude += Math.PI / 3) {
        const line = [];
        for (let i = 0; i <= 80; i++) { const latitude = -Math.PI / 2 + Math.PI * i / 80; line.push([Math.cos(latitude) * Math.cos(longitude), Math.cos(latitude) * Math.sin(longitude), Math.sin(latitude)]); }
        this.drawLine(line, "#dce3e8");
      }
      for (const latitude of [-Math.PI / 3, -Math.PI / 6, 0, Math.PI / 6, Math.PI / 3]) {
        const line = [];
        for (let i = 0; i <= 100; i++) { const a = TAU * i / 100; line.push([Math.cos(latitude) * Math.cos(a), Math.cos(latitude) * Math.sin(a), Math.sin(latitude)]); }
        this.drawLine(line, latitude === 0 ? "#bbc7cf" : "#dce3e8");
      }
      c.font = "11px sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
      [[1, 0, 0], [0, 1, 0], [0, 0, 1]].forEach((axis, i) => {
        this.drawLine([[0, 0, 0], axis], "#c0cbd3");
        const p = this.project(axis.map(v => v * 1.12)); c.fillStyle = "#6a7b88"; c.fillText(["+x", "+y", "+z"][i], p.x, p.y);
      });
      this.projected = this.points.map(point => ({ ...point, ...this.project(point.direction) })).sort((a, b) => a.depth - b.depth);
      for (const point of this.projected) {
        const selected = point.id === this.activeId, r = selected ? 6 : 4.5;
        c.globalAlpha = point.depth < 0 && !selected ? .42 : 1;
        c.fillStyle = point.split === "test" ? "#d65f00" : "#0072b2";
        c.strokeStyle = "#f8fafb"; c.lineWidth = 1.1; c.beginPath();
        if (point.split === "test") { c.moveTo(point.x, point.y - r - 1); c.lineTo(point.x + r + 1, point.y + r); c.lineTo(point.x - r - 1, point.y + r); c.closePath(); }
        else c.arc(point.x, point.y, r, 0, TAU);
        c.fill(); c.stroke();
        if (selected) { c.globalAlpha = 1; c.strokeStyle = "#172f42"; c.lineWidth = 1.7; c.beginPath(); c.arc(point.x, point.y, 10, 0, TAU); c.stroke(); }
      }
      c.globalAlpha = 1;
      if (!this.points.length) { c.fillStyle = "#6a7b88"; c.font = "12px sans-serif"; c.fillText("Camera directions unavailable", w / 2, h / 2); }
      this.updateLiveMarker();
    }
    pick(x, y) {
      const hits = this.projected.map(point => ({ point, distance: Math.hypot(point.x - x, point.y - y) }))
        .filter(hit => hit.distance <= 11).sort((a, b) => a.distance - b.distance || b.point.depth - a.point.depth);
      if (!hits.length) return;
      const key = hits.map(hit => hit.point.id).join("|");
      const index = this.lastPick?.key === key ? (this.lastPick.index + 1) % hits.length : 0;
      this.lastPick = { key, index }; this.onSelect(hits[index].point.view);
    }
    getState() {
      return { activeId: this.activeId, center: this.center?.slice(), azimuth, elevation,
        points: this.projected.map(({ id, split, direction, x, y, depth }) => ({ id, split, direction: direction.slice(), x, y, depth })),
        live: this.live && { ...this.live } };
    }
    dispose() { this.listeners.forEach(([type, listener]) => this.canvas.removeEventListener(type, listener)); this.points = []; this.projected = []; }
  }
  global.GalaxyCameraMap = GalaxyCameraMap;
})(window);
