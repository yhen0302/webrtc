import { createStore } from 'vuex'

export default createStore({
  // strict: process.env.NODE_ENV !== 'production',
  state: () => {
    return {
      version: '1.0'
    }
  },
  mutations: {},
  getters: {},
  modules: {}
})
