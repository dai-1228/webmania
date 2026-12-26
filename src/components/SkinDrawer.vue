<template>
  <v-list class="overflow-y-auto" style="width: 400px; height: 100%;">
    <v-row class="my-0 mx-4">
      <v-select
        :items="skinItems"
        :menu-props="{ maxHeight: 500 }"
        item-text="label"
        item-value="value"
        v-model="computedSkin"
        :label="$t('options.skin.skin')"
      ></v-select>
    </v-row>
    <v-row class="my-0 mx-4">
      <div class="d-flex flex-wrap align-center">
        <v-btn
          color="blue darken-1"
          :loading="importing"
          :disabled="deleting"
          @click="$refs.skinFileInput.click()"
          class="mr-2 mb-1"
        >
          <v-icon left>mdi-upload</v-icon>
          <span class="mr-2">{{ importing ? $t('options.skin.importingSkin') : $t('options.skin.importSkin') }}</span>
        </v-btn>
        <v-btn
          v-if="selectedImportedSkin"
          color="red darken-1"
          :loading="deleting"
          :disabled="importing"
          @click="onDeleteImportedSkin"
          class="mb-1"
        >
          <v-icon left>mdi-delete</v-icon>
          <span class="mr-2">{{ $t('options.skin.deleteSkin') }}</span>
        </v-btn>
        <input
          ref="skinFileInput"
          type="file"
          accept=".osk"
          style="display: none"
          @change="onSkinFileChange"
        >
      </div>
    </v-row>
    <v-row v-if="importError" class="my-0 mx-4">
      <v-alert
        type="error"
        dense
        dismissible
        :value="!!importError"
        class="ma-0"
        style="width: 100%"
        @input="onDismissError"
      >{{ errorMessage }}</v-alert>
    </v-row>
    <v-row class="my-0 mx-4">
      <v-select
        :items="bmsStyles"
        item-text="label"
        item-value="value"
        v-model="computedBmsStyle"
        :label="$t('options.skin.bmsstyle')"
      ></v-select>
    </v-row>
    <v-row v-for="(item, index) in items"
      :key="index"
      class="my-0 mx-4"
    >
      <div>
        <v-switch :disabled="item.toggle == null" dense :input-value="self[item.toggle]" @change="onChangeShowParameter(item.toggle, $event)"></v-switch>
      </div>
      <div class="align-self-center pr-4">{{ $t(item.id) }}</div>
      <div v-if="item.position != null" class="d-flex align-center pr-4">
        <v-icon>mdi-arrow-up-down</v-icon>
        <v-text-field
          :value="self[item.position] * 100"
          class="mt-0 pt-0"
          hide-details
          single-line
          type="number"
          style="width: 45px"
          @input="onChangeSkinParameter(item.position, $event)"
        ></v-text-field>
      </div>
      <div v-if="item.size != null" class="d-flex align-center pr-4">
        <v-icon>mdi-arrow-top-right-bottom-left-bold</v-icon>
        <v-text-field
          :value="self[item.size] * 100"
          class="mt-0 pt-0"
          hide-details
          single-line
          type="number"
          style="width: 45px"
          @input="onChangeSkinParameter(item.size, $event)"
        ></v-text-field>
      </div>
      <div v-if="item.sizeX != null" class="d-flex align-center pr-4">
        <v-icon>mdi-arrow-left-right-bold</v-icon>
        <v-text-field
          :value="self[item.sizeX] * 100"
          class="mt-0 pt-0"
          hide-details
          single-line
          type="number"
          style="width: 45px"
          @input="onChangeSkinParameter(item.sizeX, $event)"
        ></v-text-field>
      </div>
      <div v-if="item.sizeY != null" class="d-flex align-center pr-4">
        <v-icon>mdi-arrow-up-down-bold</v-icon>
        <v-text-field
          :value="self[item.sizeY] * 100"
          class="mt-0 pt-0"
          hide-details
          single-line
          type="number"
          style="width: 45px"
          @input="onChangeSkinParameter(item.sizeY, $event)"
        ></v-text-field>
      </div>
      <div v-if="item.opacity != null" class="d-flex align-center pr-4">
        <v-icon>mdi-opacity</v-icon>
        <v-text-field
          :value="self[item.opacity] * 100"
          class="mt-0 pt-0"
          hide-details
          single-line
          type="number"
          style="width: 45px"
          @input="onChangeSkinParameter(item.opacity, $event)"
        ></v-text-field>
      </div>
      <div v-if="item.gradient != null" class="d-flex align-center pr-4">
        <v-icon>mdi-gradient</v-icon>
        <v-text-field
          :value="self[item.gradient] * 100"
          class="mt-0 pt-0"
          hide-details
          single-line
          type="number"
          style="width: 45px"
          @input="onChangeSkinParameter(item.gradient, $event)"
        ></v-text-field>
      </div>
      <div v-if="item.expand != null" class="d-flex align-center pr-4">
        <v-icon>mdi-arrow-expand-all</v-icon>
        <v-text-field
          :value="self[item.expand] * 100"
          class="mt-0 pt-0"
          hide-details
          single-line
          type="number"
          style="width: 45px"
          @input="onChangeSkinParameter(item.expand, $event)"
        ></v-text-field>
      </div>
    </v-row>
    <v-row class="my-0 mx-4">
      <v-btn color="blue darken-1" @click="onResetSkin">
        <v-icon left>mdi-replay</v-icon>
        <span class="mr-2">{{ $t('general.reset') }}</span>
      </v-btn>
    </v-row>
  </v-list>
</template>

<script>
import { mapActions, mapGetters } from 'vuex'
import info from '../models/info'
import {
  initSkinLibrary,
  importOsuSkinFile,
  deleteImportedSkin,
  getSkinLibraryState,
} from '../plugins/skin-store'

export default {
  name: 'SkinDrawer',
  data() {
    return {
      self: this,
      bmsStyles: [
        {
          value: 'bmsnone',
          label: this.$t('options.skin.bmsnone'),
        },
        {
          value: 'bmsleft',
          label: this.$t('options.skin.bmsleft'),
        },
        {
          value: 'bmsright',
          label: this.$t('options.skin.bmsright'),
        },
      ],
      importing: false,
      deleting: false,
      importError: null,
      items: [
        { id: 'options.skin.upscroll', toggle: 'upScroll' },
        { id: 'options.skin.hint', toggle: 'showHint' },
        { id: 'options.skin.columns', toggle: 'showReceptors', position: 'hitPosition', sizeX: 'columnSize' },
        { id: 'options.skin.background', toggle: 'showBackground', opacity: 'backgroundOpacity' },
        { id: 'options.skin.combo', toggle: 'showCombo', position: 'comboPosition', size: 'comboSize' },
        { id: 'options.skin.judgement', toggle: 'showJudgement', position: 'judgementPosition', size: 'judgementSize', expand: 'judgementBounce' },
        { id: 'options.skin.effects', toggle: 'showEffects', size: 'effectSize' },
        { id: 'options.skin.info', toggle: 'showInfo', size: 'infoSize' },
        { id: 'options.skin.score', toggle: 'showJudgements', size: 'judgementsSize' },
        { id: 'options.skin.timing', toggle: 'showOffset', sizeX: 'offsetSizeX', sizeY: 'offsetSizeY' },
        { id: 'options.skin.accuracy', toggle: 'showAccuracy', size: 'accuracySize' },
        { id: 'options.skin.time', toggle: 'showSongMeter', size: 'songMeterSize' },
        { id: 'options.skin.lanecovertop', toggle: 'showLaneCoverTop', position: 'laneCoverTopPosition', gradient: 'laneCoverTopFade' },
        { id: 'options.skin.lanecoverbottom', toggle: 'showLaneCoverBottom', position: 'laneCoverBottomPosition', gradient: 'laneCoverBottomFade' },
        { id: 'options.skin.fps', toggle: 'showFps', size: 'fpsSize' },
      ]
    };
  },
  created() {
    initSkinLibrary()
      .then(() => this.ensureValidSelectedSkin())
      .catch(() => {})
  },
  mounted() {
    document.getElementById('canvasWrapper').style.width = 'calc(100% - 400px)'
  },
  destroyed() {
    document.getElementById('canvasWrapper').style.width = '100%'
  },
  computed: {
    ...mapGetters([
      'accuracySize',
      'backgroundOpacity',
      'bmsStyle',
      'columnSize',
      'comboPosition',
      'comboSize',
      'effectSize',
      'fpsSize',
      'hitPosition',
      'infoSize',
      'judgementBounce',
      'judgementPosition',
      'judgementSize',
      'judgementsSize',
      'laneCoverBottomFade',
      'laneCoverBottomPosition',
      'laneCoverTopFade',
      'laneCoverTopPosition',
      'offsetSizeX',
      'offsetSizeY',
      'showAccuracy',
      'showBackground',
      'showCombo',
      'showEffects',
      'showFps',
      'showHint',
      'showInfo',
      'showJudgement',
      'showJudgements',
      'showLaneCoverBottom',
      'showLaneCoverTop',
      'showLighting',
      'showOffset',
      'showReceptors',
      'showSongMeter',
      'skin',
      'songMeterSize',
      'upScroll',
    ]),
    importedSkins() {
      return getSkinLibraryState().importedSkins
    },
    skinItems() {
      const builtInSkins = Object.keys(info.skins).map((skin) => {
        return { value: skin, label: this.$t('skins.' + skin) }
      })
      const importedSkins = this.importedSkins.map((skin) => {
        const author = skin.author ? ' — ' + skin.author : ''
        return {
          value: skin.id,
          label: this.$t('options.skin.importedTag') + ' ' + skin.name + author,
        }
      })
      return importedSkins.concat(builtInSkins)
    },
    selectedImportedSkin() {
      return this.importedSkins.find((skin) => skin.id === this.skin) || null
    },
    errorMessage() {
      if (!this.importError) return ''
      const key = 'upload.' + this.importError
      return this.$te(key) ? this.$t(key) : this.$t('upload.skinimportfailed')
    },
    computedSkin: {
      get () {
        return this.skin
      },
      set (value) {
        this.changeSkinParameterWithEvent({ id: 'skin', value })
      }
    },
    computedBmsStyle: {
      get () {
        return this.bmsStyle
      },
      set (value) {
        this.changeSkinParameterWithEvent({ id: 'bmsStyle', value })
      }
    }
  },
  methods: {
    ...mapActions([
      'changeSkinParameterWithEvent',
      'changeSkinParameter',
      'resetSkin',
    ]),
    onChangeShowParameter(id, value) {
      this.changeSkinParameter({ id, value: value ? true : false })
    },
    onChangeSkinParameter(id, value) {
      this.changeSkinParameter({ id, value: value / 100 })
    },
    onResetSkin() {
      this.resetSkin()
    },
    ensureValidSelectedSkin() {
      const library = getSkinLibraryState()
      if (!library.ready) return
      if (Object.prototype.hasOwnProperty.call(info.skins, this.skin)) return
      if (library.importedSkins.some((skin) => skin.id === this.skin)) return
      this.changeSkinParameterWithEvent({ id: 'skin', value: 'arrowsColor' })
    },
    async onSkinFileChange(event) {
      const files = event.target.files
      const file = files && files[0]
      event.target.value = ''
      if (!file) return
      this.importing = true
      this.importError = null
      try {
        const manifest = await importOsuSkinFile(file)
        this.changeSkinParameterWithEvent({ id: 'skin', value: manifest.id })
      } catch (err) {
        const code = err && err.code
        if (code === 'invalidskin') {
          this.importError = 'invalidskin'
        } else if (code === 'invalidosk' || code === 'corruptosk') {
          this.importError = 'invalidosk'
        } else {
          this.importError = 'skinimportfailed'
        }
      } finally {
        this.importing = false
      }
    },
    async onDeleteImportedSkin() {
      const target = this.selectedImportedSkin
      if (!target) return
      const message = this.$t('options.skin.deleteSkinConfirm', { name: target.name })
      if (!window.confirm(message)) return
      this.deleting = true
      this.importError = null
      try {
        await deleteImportedSkin(target.id)
        if (this.skin === target.id) {
          this.changeSkinParameterWithEvent({ id: 'skin', value: 'arrowsColor' })
        }
      } catch (err) {
        void err
        this.importError = 'skinimportfailed'
      } finally {
        this.deleting = false
      }
    },
    onDismissError() {
      this.importError = null
    },
  }
}
</script>