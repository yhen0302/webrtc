import { createApp } from 'vue'
import './style.css'
import App from './App.vue'
import router from "./router/index.js"
import ElementPlus from 'element-plus'
import 'element-plus/dist/index.css'
import store from './store'


createApp(App).use(ElementPlus).use(router).use(store).mount('#app')
