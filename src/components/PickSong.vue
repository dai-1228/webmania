<template>
  <div>
    <v-card v-if="innerDifficulties.length == 0">
      <v-card-text>
        <v-row class="d-flex flex-column" dense align="center" justify="center">
          <v-icon class="mt-5" size="60">
            mdi-cloud-upload
          </v-icon>
          <p>
            {{ $t('upload.picksong') }}
          </p>
          <p style="color: #ac2121; font-weight: bold;">
            {{ $t('upload.warning') }}
          </p>
        </v-row>
      </v-card-text>
    </v-card>

    <v-card v-if="innerDifficulties.length != 0">

      <v-card-text>
        <div style="color: white">
          <h2 class="text-center">{{ innerDifficulties[selectedDifficulty].beatmap.artist }} - {{ innerDifficulties[selectedDifficulty].beatmap.title }}</h2>
          <h3 class="text-center ma-4">{{ innerDifficulties[selectedDifficulty].beatmap.difficultyName }}</h3>
          <div class="d-flex flex-row justify-center align-center ma-4">
            <img v-if="innerDifficulties[selectedDifficulty].image" class="beatmap-image" :src="innerDifficulties[selectedDifficulty].image"/>
            <div v-else class="beatmap-image"></div>
            <div class="mx-4">
              <div>{{ $t('picksong.starrating') }}: {{ innerDifficulties[selectedDifficulty].starRating.toFixed(2) }}</div>
              <div v-if="danLabel">{{ $t('picksong.dan') }}: {{ danLabel }}<span v-if="danNumeric"> ({{ danNumeric }})</span></div>
              <div>{{ $t('picksong.length') }}: {{ innerDifficulties[selectedDifficulty].beatmap.length / songRate | time }}</div>
              <div>{{ $t('picksong.bpm') }}: {{ (innerDifficulties[selectedDifficulty].beatmap.bpm * songRate).toFixed(0) }}</div>
              <!--div>{{ $t('picksong.timingwindows') }}: {{ innerDifficulties[selectedDifficulty].beatmap.timingWindows }}</div-->
              <div>{{ $t('picksong.keys') }}: {{ innerDifficulties[selectedDifficulty].beatmap.keys }}</div>
              <div>{{ $t('picksong.notes') }}: {{ innerDifficulties[selectedDifficulty].beatmap.numberNotes }}</div>
              <div>{{ $t('picksong.longnotes') }}: {{ innerDifficulties[selectedDifficulty].beatmap.numberLongnotes }}</div>
            </div>
          </div>
          
          <div class="d-flex flex-wrap justify-center">
          <v-btn
            class="ma-2"
            large
            fab
            v-for="(key, index) in innerDifficulties"
            :key="index"
            @click="changeDifficulty(index)"
          >
            <img class="difficulty-image" :src="difficultyLogo"/>
          </v-btn>
          </div>
        </div>

        <div class="d-flex flex-row">
          <v-text-field :rules="timingWindowsRules" :label="$t('picksong.timingwindows')" class="mx-4" v-model="computedTimingWindows"></v-text-field>
          <v-text-field :rules="bpmRules" :label="$t('picksong.bpm')" class="mx-4" v-model="computedBpm"></v-text-field>
          <v-text-field :rules="songRateRules" :label="$t('picksong.songrate')" class="mx-4" v-model="computedSongRate"></v-text-field>
        </div>
        <div class="d-flex flex-row">
          <v-checkbox :label="$t('picksong.noscratch')" class="mx-4" v-model="mods.noscratch"></v-checkbox>
          <v-checkbox :label="$t('picksong.mirror')" class="mx-4" v-model="mods.mirror"></v-checkbox>
          <v-checkbox :label="$t('picksong.random')" class="mx-4" v-model="mods.random"></v-checkbox>
        </div>
      </v-card-text>

      <v-card-actions>
        <v-spacer></v-spacer>
        <v-btn
          color="blue darken-1"
          @click="playSong"
          class="mx-4"
          :loading="loadingMedia"
          :disabled="loadingMedia"
        >
          {{ $t('picksong.play') }}
        </v-btn>
        <v-checkbox
          :label="$t('header.fullscreen')"
          v-model="computedFullScreen"
          class="mx-4"
        >
        </v-checkbox>
        <v-spacer></v-spacer>
      </v-card-actions>

    </v-card>

  </div>
</template>

<script>
import StarRating from '../plugins/star-rating'
import Xdc1 from '../plugins/xdc1'
import { mapActions, mapGetters } from 'vuex';

const starRatingCache = new WeakMap()
const danCache = new WeakMap()

export default {
  name: 'PickSong',
  data() {
    return {
      mods: {
        noscratch: false,
        random: false,
        mirror: false,
      },
      innerDifficulties: [],
      difficultyLogo: require('@/assets/app/logo-dark.png'),
      selectedDifficulty: 0,
      songRate: 1,
      timingWindows: 0,
      danLabel: '',
      danNumeric: '',
      danToken: 0,
      loadingMedia: false,
      songRateRules: [
        v  => !isNaN(Number(v)) ? true : this.$t('rules.number'),
        v  => v >= 0.1 && v <= 20 ? true : this.$t('rules.value', {min: 0.1, max: 20}),
      ],
      timingWindowsRules: [
        v  => !isNaN(Number(v)) ? true : this.$t('rules.number'),
        v  => v >= 0 && v <= 10 ? true : this.$t('rules.value', {min: 0, max: 10}),
      ],
      bpmRules: [
        v  => !isNaN(Number(v)) ? true : this.$t('rules.number'),
        v  => v >= this.innerDifficulties[this.selectedDifficulty].beatmap.bpm * 0.1 && v <= this.innerDifficulties[this.selectedDifficulty].beatmap.bpm * 20 ? true : this.$t('rules.value', {min: this.innerDifficulties[this.selectedDifficulty].beatmap.bpm * 0.1 , max: this.innerDifficulties[this.selectedDifficulty].beatmap.bpm * 20 }),
      ],
    }
  },
  mounted() {
    this.innerDifficulties = this.difficulties
    this.newDifficulties()
  },
  props: ['difficulties'],
  computed: {
    ...mapGetters(['fullscreen']),
    computedFullScreen: {
      get () {
        return this.fullscreen
      },
      set (value) {
        this.changeGeneralParameter({ id: 'fullscreen', value})
      }
    },
    computedBpm: {
      get () {
        return this.innerDifficulties[this.selectedDifficulty].beatmap.bpm * this.songRate
      },
      set (value) {
        let number = Number(value)
        let newRate = number / this.innerDifficulties[this.selectedDifficulty].beatmap.bpm
        for(var rule of this.songRateRules) {
          if (rule(newRate) != true) return
        }
        this.songRate = newRate
        this.calcStarRatings()
      }
    },
    computedSongRate: {
      get () {
        return this.songRate
      },
      set (value) {
        let number = Number(value)
        for(var rule of this.songRateRules) {
          if (rule(number) != true) return
        }
        this.songRate = number
        this.calcStarRatings()
      }
    },
    computedTimingWindows: {
      get () {
        return this.timingWindows
      },
      set (value) {
        let number = Number(value)
        for(var rule of this.timingWindowsRules) {
          if (rule(number) != true) return
        }
        this.timingWindows = number
      }
    },
  },
  watch:
  {
    'difficulties'(){
        this.innerDifficulties = [... this.difficulties]
        this.newDifficulties()
    }
  },
  methods: {
    ...mapActions(['changeGeneralParameter']),
    newDifficulties() {
      this.selectedDifficulty = 0
      this.songRate = 1
      this.calcStarRatings()
    },
    changeDifficulty(index) {
      this.selectedDifficulty = index
      this.timingWindows = this.innerDifficulties[this.selectedDifficulty].beatmap.timingWindows
      this.updateDan()
    },
    calcStarRatings() {
      if(this.innerDifficulties[this.selectedDifficulty] != null)
        this.timingWindows = this.innerDifficulties[this.selectedDifficulty].beatmap.timingWindows
      const rate = Number(this.songRate)
      for(let difficulty of this.innerDifficulties) {
        const beatmap = difficulty.beatmap
        let cache = starRatingCache.get(beatmap)
        if(cache == null) {
          cache = new Map()
          starRatingCache.set(beatmap, cache)
        }
        let starRating = cache.get(rate)
        if(starRating == null) {
          starRating = StarRating.getStarRating(beatmap.notes, parseInt(beatmap.keys), rate)
          cache.set(rate, starRating)
        }
        difficulty.starRating = starRating
      }
      this.innerDifficulties.sort((difficulty1, difficulty2) => difficulty1.starRating - difficulty2.starRating)
      this.updateDan()
    },
    updateDan() {
      const token = ++this.danToken
      this.danLabel = ''
      this.danNumeric = ''
      let difficulty = this.innerDifficulties[this.selectedDifficulty]
      if(difficulty == null) return
      if(typeof difficulty.loadImage === 'function' && difficulty.image == null) {
        difficulty.loadImage()
      }
      if(parseInt(difficulty.beatmap.keys) !== 4) return
      const rate = Number(this.songRate)
      let cache = danCache.get(difficulty.beatmap)
      let cached = cache != null ? cache.get(rate) : null
      if(cached != null) {
        this.danLabel = cached.label
        this.danNumeric = cached.numeric
        return
      }
      setTimeout(() => {
        if(token !== this.danToken) return
        if(this.innerDifficulties[this.selectedDifficulty] !== difficulty) return
        if(Number(this.songRate) !== rate) return
        try {
          let result = Xdc1.calculate(difficulty.beatmap.notes, rate)
          if(result != null && result.dan != null) {
            let map = danCache.get(difficulty.beatmap)
            if(map == null) {
              map = new Map()
              danCache.set(difficulty.beatmap, map)
            }
            map.set(rate, result.dan)
            this.danLabel = result.dan.label
            this.danNumeric = result.dan.numeric
          }
        } catch(err) {
          console.log('Dan calculation failed', err)
        }
      }, 0)
    },
    async playSong() {
      if(this.loadingMedia) return
      const difficulty = this.innerDifficulties[this.selectedDifficulty]
      if(difficulty == null) return
      if(typeof difficulty.loadMedia === 'function') {
        this.loadingMedia = true
        try {
          await difficulty.loadMedia()
        } catch(err) {
          console.log('Media loading failed', err)
        } finally {
          this.loadingMedia = false
        }
      }
      this.$emit('close')
      let canvas = document.getElementById('gameCanvas')
      if(canvas != null) {
        let loadSongEvent = new CustomEvent('loadSong', {'detail': {...difficulty, songRate: this.songRate, timingWindows: this.timingWindows, mods: this.mods } })
        canvas.dispatchEvent(loadSongEvent)
        if(this.fullscreen) {
          let makeFullscreenEvent = new CustomEvent('makeFullscreen')
          canvas.dispatchEvent(makeFullscreenEvent)
        }
      }
    }
  }
}
</script>

<style>
.beatmap-image {
  object-fit: contain;
    width: 300px;
    height: 169px;
}
.difficulty-image {
    width: 48px;
    height: 48px;
}
</style>