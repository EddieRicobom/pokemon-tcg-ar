<script setup lang="ts">
defineProps<{ reading?: boolean }>();
</script>

<template>
  <section class="dex-shell" :class="{ reading }" aria-label="Dispositivo Pokédex">
    <div class="left-panel">
      <header class="top-bar" aria-hidden="true">
        <span class="lens"><i /></span>
        <span class="led red" /><span class="led amber" /><span class="led green" />
        <strong>POKÉDEX</strong>
      </header>
      <div class="screen-frame"><div class="screen"><slot name="screen" /></div></div>
      <div class="lower-controls"><slot name="controls" /></div>
    </div>
    <div class="hinge" aria-hidden="true"><i /><i /><i /></div>
    <div class="right-panel">
      <div class="right-cap" aria-hidden="true" />
      <div class="secondary"><slot name="secondary" /></div>
    </div>
  </section>
</template>

<style scoped>
.dex-shell { --red:#c9172c; display:grid; grid-template-columns:minmax(0,1fr) 24px minmax(0,1fr); width:min(100%, 1100px); margin:0 auto; color:#151c1b; filter:drop-shadow(0 10px 12px #0007); animation:boot .45s ease-out; }
.left-panel,.right-panel { min-width:0; background:linear-gradient(125deg,#ee3e4d 0%,var(--red) 25%,#9c0a20 100%); border:4px solid #6f0b1b; box-shadow:inset 3px 3px #ff7880,inset -5px -5px #830a1b; }
.left-panel { border-radius:24px 8px 8px 22px; padding:14px; }
.right-panel { border-radius:7px 24px 22px 7px; padding:20px 14px 14px; display:flex; flex-direction:column; }
.top-bar { min-height:68px; display:flex; align-items:flex-start; gap:8px; padding-bottom:10px; border-bottom:4px solid #870b20; }
.top-bar strong { color:#ffcad0; font-size:.7rem; letter-spacing:.14em; margin-left:auto; padding-top:12px; }
.lens { width:59px;height:59px;flex:none;border:5px solid #eaf2ef;border-radius:50%;background:radial-gradient(circle at 30% 27%,#fff 0 5%,#8df6ff 6% 17%,#05a5d0 40%,#034e90 75%); box-shadow:0 0 0 3px #6b0a19,0 2px 5px #0009; }
.led { width:13px;height:13px;border-radius:50%;border:2px solid #71101d;box-shadow:inset 1px 1px #fff8; }
.led.red { background:#e34c43 }.led.amber { background:#f8d252 }.led.green { background:#85c85c }
.reading .led.green { animation:blink .45s steps(2) infinite;box-shadow:0 0 8px #b2ff6c; }
.screen-frame { margin:16px 0; padding:15px; background:#d3d7c9; border:4px solid #5c635b; border-radius:9px 9px 9px 32px; box-shadow:inset 2px 2px white,0 4px #780b1c; }
.screen { min-height:300px; overflow:hidden; background:#d6e8d3; border:4px solid #434e44; border-radius:5px; }
.lower-controls { min-height:130px; }
.hinge { border:3px solid #700a1a; background:linear-gradient(90deg,#7b0b1b,#df2f40 45%,#8d0b1d); display:flex; flex-direction:column; justify-content:space-evenly; }
.hinge i { display:block;height:12px;border-block:2px solid #700a1a;background:#b61b2e; }
.right-cap { height:48px; border-bottom:4px solid #870b20; margin-bottom:16px; }
.secondary { background:#a7c390; border:5px solid #4b5f46; border-radius:8px; box-shadow:inset 0 2px 8px #49664688; padding:14px; min-height:400px; flex:1; min-width:0; }
@keyframes boot { from { opacity:0;transform:scale(.97) } to { opacity:1;transform:scale(1) } }
@keyframes blink { to { opacity:.4 } }
@media (max-width:700px) { .dex-shell { grid-template-columns:minmax(0,1fr); max-width:540px }.left-panel { border-radius:20px 20px 5px 5px }.hinge { height:20px;flex-direction:row }.hinge i { width:18%;height:auto;border:0;border-inline:2px solid #700a1a }.right-panel { border-radius:5px 5px 20px 20px;padding-top:12px }.right-cap { display:none }.secondary { min-height:250px }.screen { min-height:250px } }
@media (prefers-reduced-motion:reduce) { .dex-shell,.reading .led.green { animation:none } }
</style>
