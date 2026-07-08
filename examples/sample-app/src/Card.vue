<template>
  <div class="card bg-[#1A73E8] p-[17px]" style="color: #202124; margin: 9px">
    <slot />
  </div>
</template>

<script lang="ts">
export default {
  name: 'Card',
};
</script>

<style scoped>
.card {
  border: 1px solid #dadce0;
  padding: 16px;
  font-family: Georgia, serif;
}
</style>
