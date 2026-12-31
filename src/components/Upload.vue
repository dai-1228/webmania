<template>
  <div id="drop-zone" :class="{ 'dropping': dragover }">

    <!-- LOADING DIALOG -->

    <v-dialog
      v-model="loading"
      persistent
      width="300"
    >
      <v-card
        color="primary"
        dark
      >
        <v-card-text>
          {{ $t('general.loading') }}
          <v-progress-linear
            indeterminate
            color="white"
            class="mb-0"
          ></v-progress-linear>
        </v-card-text>
      </v-card>
    </v-dialog>

    <!-- ERROR DIALOG -->
    <v-dialog
      v-model="error"
      max-width="300"
    >
      <v-card>
        <v-card-title class="headline">
          {{ $t('general.error') }}
        </v-card-title>
        <v-card-text>{{ $t('upload.' + errorCode) }}</v-card-text>
        <v-card-actions>
          <v-spacer></v-spacer>
          <v-btn
            color="blue darken-1"
            text
            @click="error = false"
          >
            OK
          </v-btn>
          <v-spacer></v-spacer>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<script>
import FileParser from '../plugins/file-parser'
import { importOsuSkinFile } from '../plugins/skin-store'
export default {
  name: 'Upload',
  data() {
    return {
      lastTarget: null,
      dragover: false,
      error: false,
      errorCode: 'corruptosz',
      loading: false,
      loadToken: 0,
    };
  },
  created() {
    window.addEventListener("dragenter", (e) => {
      this.dragover = true
      this.lastTarget = e.target;
    });

    window.addEventListener("dragleave", (e) => {
      e.preventDefault();
      if (e.target === document || e.target === this.lastTarget) {
        this.dragover = false
      }
    });

    window.addEventListener("dragover", (e) => {
      e.preventDefault();
    });

    window.addEventListener("drop", (e) => {
      e.preventDefault();
      this.dragover = false
      this.onDrop(e)
    });
  },
  methods: {
    async onDrop(e) {
      const token = ++this.loadToken
      const droppedFiles = e.dataTransfer && e.dataTransfer.files
        ? Array.from(e.dataTransfer.files)
        : []
      if (droppedFiles.length === 1 && droppedFiles[0].name.toLowerCase().endsWith('.osk')) {
        await this.onDropOsk(droppedFiles[0])
        return
      }
      this.loading = true
      this.error = false
      try {
        let files = []
        const items = e.dataTransfer && e.dataTransfer.items ? Array.from(e.dataTransfer.items) : []
        for(let item of items) {
          if (item != null && item.kind == 'file' && typeof item.webkitGetAsEntry === 'function') {
            const entry = item.webkitGetAsEntry()
            if (entry != null) files.push(entry)
          }
        }
        if(files.length == 0) return
        const difficulties = await FileParser.parseFiles(files)
        if(token !== this.loadToken) return
        let header = document.getElementById('header')
        if(header != null) {
          let newDifficultiesEvent = new CustomEvent('newDifficulties', {'detail': difficulties})
          header.dispatchEvent(newDifficultiesEvent)
        }
      } catch(err) {
        if(token !== this.loadToken) return
        this.errorCode = typeof err === 'string' ? err : 'invalidformat'
        this.error = true
      } finally {
        if(token === this.loadToken) this.loading = false
      }
    },
    async onDropOsk(file) {
      this.loading = true
      this.error = false
      try {
        const manifest = await importOsuSkinFile(file)
        if (this.$store) {
          this.$store.dispatch('changeSkinParameterWithEvent', { id: 'skin', value: manifest.id })
        }
      } catch (err) {
        const code = err && err.code
        if (code === 'invalidskin') {
          this.errorCode = 'invalidskin'
        } else if (code === 'invalidosk' || code === 'corruptosk') {
          this.errorCode = 'invalidosk'
        } else {
          this.errorCode = 'skinimportfailed'
        }
        this.error = true
      } finally {
        this.loading = false
      }
    },
  },
};
</script>
<style>
#drop-zone {
  width: 100%;
  height: 100%;
  position: fixed;
  visibility: hidden;
  z-index: 999;
}
.dropping {
  background-color: #d3d3d388;
  visibility: visible !important;
}
</style>