<template>
    <div class="not-found">404 not found</div>
</template>
<script lang="ts">
export default {
    name: "404",
    components: {},
}
</script>
<style>
.not-found {
    width: 100%;
    height: 100%;
    overflow: hidden;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 24px;
    font-weight: bold;
    color: var(--text-primary);
    background-color: var(--bg-main);
}
</style>