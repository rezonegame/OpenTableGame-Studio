<script setup lang="ts">
import {create,tools} from './model'
import {ref} from 'vue'
const d=ref(create(0,true))
</script>
<template><h1>OpenTableGame Studio</h1><button v-for="(t,i) in tools" :key="t" @click="d=create(i)">{{t}}</button><input v-model="d.title"><textarea v-model="d.rules"/></template>