<template>
  <div id='canvasWrapper'>
    <canvas
    id='gameCanvas'
    v-on:fpsChanged="this.processFpsChange"
    v-on:keyModeChanged="this.processKeyModeChange"
    v-on:skinChanged="this.processSkinChange"
    v-on:makeFullscreen="this.processFullScreen"
    v-on:volumeChanged="this.processVolumeChange"
    v-on:resetGame="this.processReset"
    v-on:loadSong="this.processLoadSong"
    ></canvas>
    <v-btn
      v-if="showSkipButton"
      color="blue darken-1"
      class="skip-intro-btn"
      :class="{ 'skip-intro-btn--above-fps': showFps }"
      @click="onSkipButtonClick"
    >
      <v-icon left>mdi-skip-next</v-icon>
      <span>{{ $t('general.skip') }}</span>
      <span class="skip-key-badge ml-2">{{ skipKeyLabel }}</span>
    </v-btn>
  </div>
</template>

<script>

// TODOS
// do pattern generator
// pick column position start or center
// show correct errors when parsing file fails
// bms: add LN support
// fix weird ln glitch
// clicking pick a song when a file is already uploaded doesn't have any indication to drag again if you'd like to add more songs (don't know if this is intentional to not overload the engine)
// Hide LN Cap

import { mapActions, mapGetters } from 'vuex';
import info from '../models/info';
import Queue from 'denque';
import { Howl, Howler } from 'howler';
import {
  loadImportedSkinRuntime,
  getLoadedImportedSkin,
  releaseLoadedImportedSkin,
} from '../plugins/skin-store';

export default {
  name: 'GameField',
  mounted() {
    addEventListener('keydown', this.processKeyDown)
    addEventListener('keyup', this.processKeyUp)

    this.loadKeyMode()

    this.loadSkin()

    Howler.volume(this.volume)

    /*this.song = new Howl({
      src: [require('@/assets/sound/cyber-loop.ogg')],
      loop: true,
      volume: this.volume,
      rate: this.bpm / 191,
    });*/

    this.start()
  },
  data() {
    return {
      /* Current map */
      accuracy: 0,
      combo: 0,
      difficulty: null,
      judgements: [0,0,0,0,0,0],
      keyMode: 4,
      length: 0,
      notes: [],
      timingWindows: 0,
      totalAccuracy: 0,
      songRate: 1,
      hitSounds: {},
      timeSounds: [],
      mainTimeSound: null,
      firstNoteTime: null,
      hasSkipped: false,
      showSkipButton: false,
      startSongTimeout: null,
      loadId: 0,
      backgroundImage: null,
      /* General */
      helperCanvas: null,
      helperContext: null,
      canvas: null,
      context: null,
      loading: false,
      pauseStartTime: null,
      pauseStopTime: -Infinity,
      paused: false,
      countdownStartTime: -Infinity,
      playStartTime: 0,
      playing: false,
      skinData: null,
      skinLoadToken: 0,
      importedBaseControls: null,
      importedBaseSkinId: null,
      lightStates: [],
      inFlippedCanvas: false,
      webmaniaBackgroundImage: null,
      lastOffsetChangeTime: -Infinity,
      /* Settings */
      offsetChangeTime: 3000,
      countdownTime: 2000,
      effectTime: 250,
      judgementEffectTime: 200,
      judgementTime: 400,
      lineWidth: 0.003,
      textSize: 0.05,
      margin: 0.02,
      /* Timers */
      addNotesInterval: null,
      gameLoopInterval: null,
      /* Draw Helpers */
      floatingLns: new Queue(),
      keysDown: null,
      lastOffsets: new Queue(),
      lastFps: new Queue(),
      lastHitTime: -Infinity,
      lastJudgement: null,
      onGoingEffects: new Queue(),
      /* Pattern variables*/
      patternIndex: 0,
      pattern: [2,1],
      lastNoteAddedTime: 0,
      lastColumns: [],
      /* Custom background */
      lastFrameTime: null,
      particles: [],
      maxParticleWidth: 0.05,
      minParticleWidth: 0.005,
      numParticles: 100,
      particleSpeedMultiplier: 0.01,
    }
  },
  computed: {
    ...mapGetters([
      'accuracySize',
      'audioOffset',
      'bmsStyle',
      'backgroundOpacity',
      'columnSize',
      'comboPosition',
      'comboSize',
      'effectSize',
      'fps',
      'fpsSize',
      'hitPosition',
      'hitPosition',
      'infoSize',
      'judgementBounce',
      'judgementPosition',
      'judgementSize',
      'judgementsSize',
      'keyBindings',
      'laneCoverBottomFade',
      'laneCoverBottomPosition',
      'laneCoverTopFade',
      'laneCoverTopPosition',
      'offsetSizeX',
      'offsetSizeY',
      'scrollSpeed',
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
      'visualOffset',
      'volume',
    ]),
    skipKeyLabel() {
      return (this.keyBindings['skip'] && this.keyBindings['skip'].key) || 'SPACE'
    },
  },
  methods: {
    ...mapActions([
      'changeGeneralParameter'
    ]),
    getNow() {
      return typeof performance !== 'undefined' ? performance.now() : Date.now()
    },
    hasKey(keyCode) {
      for(let i = 0; i < this.keyBindings[this.keyMode].length; i++) {
        if(keyCode == this.keyBindings[this.keyMode][i].code) {
          return i
        }
      }
      return null
    },
    setColumnKeyState(id, down) {
      const now = this.getNow()
      if(!Array.isArray(this.lightStates)) this.lightStates = []
      let state = this.lightStates[id]
      if(!state) {
        state = { down: false, pressTime: now, releaseTime: null }
        this.lightStates[id] = state
      }
      if(state.down === down) return
      state.down = down
      if(down) {
        state.pressTime = now
        state.releaseTime = null
      } else {
        state.releaseTime = now
      }
    },
    processKeyDown(event) {
      if(!event.repeat) {
        let isTextInput = event.target && (event.target.tagName === 'INPUT' || event.target.tagName === 'TEXTAREA' || event.target.isContentEditable)
        let skipKeyCode = (this.keyBindings['skip'] && this.keyBindings['skip'].code) || 'Space'
        if (!isTextInput && event.code == skipKeyCode && this.canSkip()) {
          event.preventDefault()
          this.skipIntro()
          return
        }
        if (event.code == this.keyBindings['pause'].code && !this.loading) {
          this.playPause()
        }
        if (event.code == this.keyBindings['restart'].code && !this.loading) {
          this.restart()
        }
        if (event.code == this.keyBindings['fullScreen'].code) {
          this.processFullScreen()
        }
        if (event.code == this.keyBindings['incrementAudioOffset'].code) {
          if(this.audioOffset + (event.shiftKey ? 1 : 5) <= 1500) {
            this.changeGeneralParameter({ id: 'audioOffset', value: this.audioOffset + (event.shiftKey ? 1 : 5) })
            if(this.playing) {
             this.resetTimeSounds()
            }
          }
          this.lastOffsetChangeTime = this.getNow()
        }
        if (event.code == this.keyBindings['decrementAudioOffset'].code) {
          if(this.audioOffset - (event.shiftKey ? 1 : 5) >= -1500) {
            this.changeGeneralParameter({ id: 'audioOffset', value: this.audioOffset - (event.shiftKey ? 1 : 5) })
            if(this.playing) {
              this.resetTimeSounds()
            }
          }
          this.lastOffsetChangeTime = this.getNow()
        }
        /*if (event.code == 'KeyG') {
          for(let timeSound of this.timeSounds) {
            console.log(timeSound.howl.seek())
            console.log((this.getNow() - this.playStartTime - timeSound.startTime - this.audioOffset) / 1000 / this.songRate)
          }
        }*/
        let now = this.getNow()
        let id = this.hasKey(event.code)
        if(id != null) {
          this.keysDown[id] = true
          this.setColumnKeyState(id, true)
          if(this.playing && !this.paused) {
            this.handleColumnPress(id, now)
          }
        }
      }
    },
    processKeyUp(event) {
      let id = this.hasKey(event.code)
      let now = this.getNow()
      if (id != null) {
        this.keysDown[id] = false
        this.setColumnKeyState(id, false)
        if(this.playing && !this.paused) {
          this.handleColumnRelease(id, now)
        }
      }
    },
    handleColumnPress(column, now) {
      const queue = this.notes && this.notes[column]
      if(!queue || queue.length === 0) return
      const nowRelative = now - this.playStartTime
      const maxFutureStart = nowRelative + this.getTimingWindow(5)
      // Only inspect notes near the front of the queue instead of scanning the whole map.
      let activeIndex = -1
      for(let i = 0; i < queue.length; i++) {
        const note = queue.peekAt(i)
        if(note && !note.completed) {
          activeIndex = i
          break
        }
      }
      while(activeIndex >= 0 && activeIndex < queue.length) {
        const note = queue.peekAt(activeIndex)
        if(!note) break
        if(note.startTime > maxFutureStart) break
        let nextActiveIndex = -1
        let nextStart = Infinity
        for(let j = activeIndex + 1; j < queue.length; j++) {
          const candidate = queue.peekAt(j)
          if(candidate && !candidate.completed) {
            nextActiveIndex = j
            nextStart = candidate.startTime
            break
          }
        }
        // Ordered hit policy: the next object locks the previous one out once it has started.
        if(nowRelative < nextStart) {
          const handled = note.objectName === 'longnote'
            ? this.handleHoldPress(column, note, nowRelative, now)
            : this.handleNotePress(column, note, nowRelative, now)
          // One key press can only apply one judgement; stop once a handler consumes it.
          if(handled) break
        }
        activeIndex = nextActiveIndex
      }
      this.cleanupColumnQueue(column)
    },
    handleNotePress(column, note, nowRelative, now) {
      const offset = nowRelative - note.startTime
      if(Math.abs(offset) > this.getTimingWindow(5)) return false
      const judgement = this.getJudgement(offset)
      if(judgement == null) return false
      note.completed = true
      this.recordBasicJudgement(column, judgement, offset, now, { effect: judgement !== 5 })
      if(judgement !== 5) {
        if(note.hitSound != null && this.hitSounds[note.hitSound] != null) {
          this.hitSounds[note.hitSound].play()
        }
        this.applyNoteLock(column, note.startTime, now)
      }
      return true
    },
    handleHoldPress(column, note, nowRelative, now) {
      const mehWindow = this.getTimingWindow(4)
      const tailOffsetRaw = nowRelative - note.endTime
      // Matches DrawableHoldNote.OnPressed's late-start guard.
      if(tailOffsetRaw > 0 && tailOffsetRaw > mehWindow) return false
      const headOffset = nowRelative - note.startTime
      if(headOffset < -this.getTimingWindow(5)) return false
      note.holding = true
      note.pressed = true
      let appliedHeadResult = false
      if(!note.headJudged) {
        const judgement = this.getJudgement(headOffset)
        if(judgement != null) {
          note.headJudged = true
          note.headJudgement = judgement
          if(judgement === 5) {
            note.headMissed = true
            note.missed = true
          }
          this.recordBasicJudgement(column, judgement, headOffset, now, { effect: judgement !== 5 })
          if(judgement !== 5) {
            if(note.hitSound != null && this.hitSounds[note.hitSound] != null) {
              this.hitSounds[note.hitSound].play()
            }
            this.applyNoteLock(column, note.startTime, now)
          }
          appliedHeadResult = true
        }
      }
      return appliedHeadResult
    },
    handleColumnRelease(column, now) {
      const queue = this.notes && this.notes[column]
      if(!queue) return
      const nowRelative = now - this.playStartTime
      let note = null
      for(let i = 0; i < queue.length; i++) {
        const candidate = queue.peekAt(i)
        if(candidate && !candidate.completed && candidate.objectName === 'longnote' && candidate.holding) {
          note = candidate
          break
        }
      }
      if(!note) return
      if(note.tailJudged) {
        note.holding = false
        note.pressed = false
        return
      }
      const tailOffset = (nowRelative - note.endTime) / 1.5
      const judgement = Math.abs(tailOffset) > this.getTimingWindow(5) ? null : this.getJudgement(tailOffset)
      if(judgement == null) {
        // Released outside the tail release window: break the body, but leave the tail to auto-miss later.
        this.judgeHoldBody(note, false)
        note.holding = false
        note.pressed = false
        return
      }
      let result = judgement
      const headHit = note.headJudged && note.headJudgement !== 5
      if(result <= 3 && (!headHit || note.bodyBroken)) {
        result = 4
      }
      note.tailJudged = true
      note.tailJudgement = result
      if(result === 5) {
        note.tailMissed = true
        note.missed = true
      }
      this.recordBasicJudgement(column, result, tailOffset, now, { effect: result !== 5 })
      this.judgeHoldBody(note, result !== 5)
      if(result !== 5) this.applyNoteLock(column, note.endTime, now)
      this.completeHoldNote(column, note)
    },
    judgeHoldBody(note, tailHit) {
      if(note.bodyJudged) return
      note.bodyJudged = true
      if(tailHit) {
        note.bodyBroken = false
      } else {
        note.bodyBroken = true
        this.combo = 0
      }
    },
    completeHoldNote(column, note) {
      note.holding = false
      note.pressed = false
      note.completed = true
      this.cleanupColumnQueue(column)
    },
    cleanupColumnQueue(column) {
      const queue = this.notes && this.notes[column]
      if(!queue) return
      while(queue.length > 0) {
        const front = queue.peekFront()
        if(!front || front.completed) queue.shift()
        else break
      }
      // Remove nearby completed notes that were hit out of order behind an earlier active note.
      // Keep this bounded so cleanup stays O(1) on long maps.
      const scanLimit = Math.min(queue.length, 64)
      if(typeof queue.removeOne === 'function') {
        for(let i = scanLimit - 1; i >= 0; i--) {
          const note = queue.peekAt(i)
          if(!note || note.completed) queue.removeOne(i)
        }
      } else {
        const kept = []
        let hasCompleted = false
        for(let i = 0; i < queue.length; i++) {
          const note = queue.peekAt(i)
          if(!note || note.completed) hasCompleted = true
          else kept.push(note)
        }
        if(hasCompleted && typeof queue.clear === 'function' && typeof queue.push === 'function') {
          queue.clear()
          for(const note of kept) queue.push(note)
        }
      }
    },
    applyNoteLock(column, targetTime, now) {
      const queue = this.notes && this.notes[column]
      if(!queue) return
      const missOffset = -this.getTimingWindow(4)
      // Stop at the first active note that ends at/after the target instead of copying the whole queue.
      for(let i = 0; i < queue.length; i++) {
        const note = queue.peekAt(i)
        if(!note || note.completed) continue
        const endTime = note.objectName === 'longnote' ? note.endTime : note.startTime
        if(endTime >= targetTime) break
        // Only force-finish an actively held long note; normal/unheld notes are left for
        // their regular late-miss timing so one key press cannot wipe out many notes.
        if(note.objectName !== 'longnote' || !note.holding) continue
        if(!note.headJudged) {
          note.headJudged = true
          note.headJudgement = 5
          note.headMissed = true
          note.missed = true
          this.recordBasicJudgement(column, 5, missOffset, now, { effect: false, pushOffset: false })
        }
        if(!note.tailJudged) {
          note.tailJudged = true
          note.tailJudgement = 5
          note.tailMissed = true
          note.missed = true
          this.recordBasicJudgement(column, 5, missOffset, now, { effect: false, pushOffset: false })
        }
        this.judgeHoldBody(note, false)
        note.holding = false
        note.pressed = false
        note.completed = true
      }
      this.cleanupColumnQueue(column)
    },
    recordBasicJudgement(column, judgement, offset, now, options = {}) {
      const maxOffset = this.getTimingWindow(4)
      if(judgement === 5) {
        this.combo = 0
        this.judgements[5] += 1
        this.totalAccuracy += this.getAccuracy(0)
        this.lastHitTime = now
        this.lastJudgement = 5
        if(options.pushOffset !== false) {
          this.lastOffsets.push({ offset: -maxOffset, startTime: now })
        }
        return
      }
      this.combo += 1
      this.judgements[judgement] += 1
      this.accuracy += this.getAccuracy(judgement)
      this.totalAccuracy += this.getAccuracy(0)
      this.lastHitTime = now
      this.lastJudgement = judgement
      this.lastOffsets.push({
        offset: offset < 0 ? Math.max(offset, -maxOffset) : Math.min(offset, maxOffset),
        startTime: now,
      })
      if(options.effect !== false) {
        this.onGoingEffects.push({ id: column, startTime: now })
      }
    },
    processKeyTap(column, offset, judgement) {
      const now = this.getNow()
      this.recordBasicJudgement(column, judgement, offset, now, { effect: judgement !== 5 })
    },
    playPause() {
      if(!this.playing) return
      let now = this.getNow()
      if(this.paused) { // play
        this.playStartTime = this.playStartTime + now - this.pauseStartTime + this.countdownTime
        this.pauseStopTime = now
        this.countdownStartTime = now
        this.paused = false
      } else { // pause
        this.pauseStartTime = now - this.pauseStopTime < this.countdownTime ? now + this.countdownTime - (now - this.pauseStopTime) : now
        this.countdownStartTime = -Infinity
        this.paused = true
        this.showSkipButton = false
        this.resetTimeSounds()
      }
    },
    resetTimeSounds() {
      for(let timeSound of this.timeSounds) {
        if(timeSound.start) {
          timeSound.start = false
          if(this.hitSounds[timeSound.name] != null) {
            this.hitSounds[timeSound.name].stop(timeSound.id)
          }
          timeSound.id = null
        }
      }
    },
    getSkipLeadIn() {
      return Math.max(2000, this.scrollSpeed)
    },
    canSkip() {
      if(!this.playing || this.paused || this.hasSkipped || this.firstNoteTime == null) return false
      let elapsedMs = this.getNow() - this.playStartTime
      return (this.firstNoteTime - elapsedMs) > this.getSkipLeadIn() + 500
    },
    skipIntro() {
      if(!this.canSkip()) return
      let now = this.getNow()
      let targetElapsedMs = this.firstNoteTime - this.getSkipLeadIn()
      this.playStartTime = now - targetElapsedMs
      this.countdownStartTime = -Infinity
      this.hasSkipped = true
      this.showSkipButton = false

      for(let timeSound of this.timeSounds) {
        if(!timeSound.start) continue
        let hitSound = this.hitSounds[timeSound.name]
        if(timeSound === this.mainTimeSound && hitSound != null && timeSound.id != null) {
          let seekSeconds = (targetElapsedMs * this.songRate - timeSound.startTime - this.audioOffset) / 1000
          if(seekSeconds >= hitSound.duration()) {
            hitSound.stop(timeSound.id)
          } else if(seekSeconds >= 0) {
            hitSound.seek(seekSeconds, timeSound.id)
          } else {
            hitSound.stop(timeSound.id)
            timeSound.start = false
            timeSound.id = null
          }
        } else {
          if(hitSound != null) {
            hitSound.stop(timeSound.id)
          }
          timeSound.start = false
          timeSound.id = null
        }
      }
      this.checkTimeSounds()
    },
    onSkipButtonClick(event) {
      if(event && event.currentTarget) {
        event.currentTarget.blur()
      }
      this.skipIntro()
    },
    restart() {
      this.processLoadSong({ detail: this.difficulty, restart: true })
    },
    start() {
      /*for(let i = 0; i < this.numParticles; i++) {
        let sizePercentage = Math.random() * (this.maxParticleWidth - this.minParticleWidth) + this.minParticleWidth
        this.particles.push({
          widthPercentage: Math.random(),
          heightPercentage: Math.random(),
          sizePercentage: sizePercentage,
          speed: sizePercentage * this.particleSpeedMultiplier,
          column: Math.floor(Math.random() * this.skinData.noteImages.length)
        })
      }*/
      this.webmaniaBackgroundImage = new Image()
      this.webmaniaBackgroundImage.src = require('@/assets/app/background.jpg')

      this.canvas = document.getElementById('gameCanvas')
      this.context = this.canvas.getContext('2d')
      this.resizeCanvas(true)

      this.helperCanvas = document.createElement("canvas")
      this.helperContext = this.helperCanvas.getContext('2d')
      this.helperCanvas.width = this.canvas.width
      this.helperCanvas.height = this.canvas.height
      this._onWindowResize = () => this.resizeCanvas()
      window.addEventListener('resize', this._onWindowResize)
      if(typeof ResizeObserver !== 'undefined' && this.canvas.parentElement) {
        this._resizeObserver = new ResizeObserver(() => this.resizeCanvas())
        this._resizeObserver.observe(this.canvas.parentElement)
      }
      
      //this.addNotes()
      //this.addNotesInterval = setInterval(() => this.addNotes(), 1000.0)
      this.gameLoopInterval = setInterval(this.updateCanvas, 1000.0 / this.fps)
    },
    updateCanvas(skipGameplay = false) {
      let now = this.getNow()
      if(!skipGameplay && this.playing && !this.paused) {
        this.checkTimeSounds()
        this.syncAudioClock()
        this.checkMisses()
      }
      this.clear()
      if(this.showBackground)
        this.drawBackground()
      this.drawStage(false)
      const importedConfig = this.getImportedConfig()
      const receptorsUnderNotes = !!(this.skinData && this.skinData.imported && importedConfig && importedConfig.keysUnderNotes)
      if(this.upScroll) {
        this.context.save()
        this.context.translate(this.canvas.width / 2, this.canvas.height / 2);
        this.context.scale(1, -1)
        this.context.translate(-this.canvas.width / 2, -this.canvas.height / 2);
        this.inFlippedCanvas = true
      }
      if(this.showHint)
        this.drawHint()
      if(this.showLighting)
        this.drawLighting()
      if(this.showReceptors && this.skinData && this.skinData.imported)
        this.drawImportedReceptorBackings()
      if(this.showReceptors && receptorsUnderNotes)
        this.drawReceptors()
      if(this.playing)
        this.drawNotes()
      if(this.showLaneCoverTop)
        this.drawLaneCoverTop()
      if(this.showLaneCoverBottom)
        this.drawLaneCoverBottom()
      if(this.showReceptors && !receptorsUnderNotes)
        this.drawReceptors()
      if(this.showEffects)
        this.drawEffects()
      if(this.upScroll) {
        this.context.restore()
        this.inFlippedCanvas = false
      }
      if(this.skinData && this.skinData.imported)
        this.drawStageForeground()
      if(this.showCombo)
        this.drawCombo()
      if(this.showJudgement)
        this.drawJudgement()
      if(this.showSongMeter)
        this.drawSongMeter()
      if(this.showAccuracy)
        this.drawAccuracy()
      if(this.showInfo && this.difficulty != null)
        this.drawInfo()
      if(this.showJudgements)
        this.drawJudgements()
      if(this.showOffset)
        this.drawOffset()
      if(now >= this.countdownStartTime && now - this.countdownTime - 200 < this.countdownStartTime)
        this.drawCountdown()
      if(this.paused)
        this.drawPaused()
      if(!this.playing) {
        if(this.loading) {
          this.drawLoading()
        } else {
          this.drawSelectSong()
        }
      }
      if(this.showFps)
        this.drawFps()
      let shouldShowSkip = this.canSkip()
      if(this.showSkipButton !== shouldShowSkip) {
        this.showSkipButton = shouldShowSkip
      }
      if(now - this.lastOffsetChangeTime < this.offsetChangeTime)
        this.drawOffsetChange()
    },
    checkTimeSounds() {
      let now = this.getNow()
      let elapsedMs = now - this.playStartTime
      for(let timeSound of this.timeSounds) {
        if(timeSound.start) continue
        if(elapsedMs < (timeSound.startTime + this.audioOffset) / this.songRate) break
        let hitSound = this.hitSounds[timeSound.name]
        if(hitSound == null) {
          timeSound.start = true
          continue
        }
        // A sound may still be loading when its first playback time arrives.
        // Keep it pending instead of permanently skipping it.
        if(hitSound.state() != 'loaded') continue
        let seekSeconds = Math.max(0, (elapsedMs * this.songRate - timeSound.startTime - this.audioOffset) / 1000)
        timeSound.start = true
        if(seekSeconds >= hitSound.duration()) continue
        if(timeSound === this.mainTimeSound) {
          this._lastHtml5AudioPos = null
          this._lastHtml5SeekTime = null
        }
        timeSound.id = hitSound.play()
        if(timeSound.id != null) {
          let seekThreshold = timeSound === this.mainTimeSound ? 0.025 : 0.005
          if(seekSeconds > seekThreshold) {
            hitSound.seek(seekSeconds, timeSound.id)
          }
        }
      }
    },
    syncAudioClock() {
      if(this.mainTimeSound == null || !this.mainTimeSound.start || this.mainTimeSound.id == null) return
      let mainSound = this.hitSounds[this.mainTimeSound.name]
      if(mainSound == null || !mainSound.playing(this.mainTimeSound.id)) return
      if(mainSound._webAudio && Howler.ctx && Howler.ctx.state !== 'running') return
      let audioPosSec = mainSound.seek(this.mainTimeSound.id)
      if(typeof audioPosSec !== 'number' || isNaN(audioPosSec) || audioPosSec < 0) return
      let now = this.getNow()
      let expectedElapsedMs = (this.mainTimeSound.startTime + this.audioOffset + audioPosSec * 1000) / this.songRate
      let actualElapsedMs = now - this.playStartTime
      let driftMs = actualElapsedMs - expectedElapsedMs
      if(!mainSound._webAudio) {
        // HTML5 audio can take a moment to start or buffer. Keep the chart on the
        // performance clock and only seek the audio to catch up; never freeze the notes.
        const lastPos = this._lastHtml5AudioPos
        const progressing = audioPosSec > 0.01 || (lastPos != null && audioPosSec > lastPos + 0.0005)
        this._lastHtml5AudioPos = audioPosSec
        if(!progressing) return
        const threshold = this._lastHtml5SeekTime == null ? 25 : 120
        if(Math.abs(driftMs) > threshold) {
          const lastSeek = this._lastHtml5SeekTime == null ? -Infinity : this._lastHtml5SeekTime
          if(now - lastSeek > 500) {
            const targetSec = Math.max(0, (actualElapsedMs * this.songRate - this.mainTimeSound.startTime - this.audioOffset) / 1000)
            const duration = mainSound.duration()
            if(!(duration > 0) || targetSec < duration) {
              this._lastHtml5SeekTime = now
              mainSound.seek(targetSec, this.mainTimeSound.id)
            }
          }
        }
        return
      }
      if(Math.abs(driftMs) > 15) {
        this.playStartTime += driftMs
      } else if(Math.abs(driftMs) > 1) {
        this.playStartTime += driftMs * 0.25
      }
    },
    resizeCanvas(immediate = false) {
      if(!this.canvas) return
      if(immediate) {
        this.applyCanvasSize()
        return
      }
      // Coalesce rapid resize/fullscreen events into a single resize + repaint so the
      // canvas is never cleared for intermediate transition frames.
      if(this._resizeFrame != null) return
      const useRaf = typeof requestAnimationFrame === 'function'
      this._resizeFrameUsesRaf = useRaf
      const schedule = useRaf
        ? (cb) => requestAnimationFrame(cb)
        : (cb) => setTimeout(cb, 16)
      this._resizeFrame = schedule(() => {
        this._resizeFrame = null
        this.applyCanvasSize()
      })
    },
    applyCanvasSize() {
      if(!this.canvas) return
      const wrapper = this.canvas.parentElement || document.getElementById('canvasWrapper')
      const rect = wrapper && typeof wrapper.getBoundingClientRect === 'function'
        ? wrapper.getBoundingClientRect()
        : null
      const cssWidth = Math.max(1, Math.round(rect && rect.width > 0 ? rect.width : (window.innerWidth || 800)))
      const cssHeight = Math.max(1, Math.round(rect && rect.height > 0 ? rect.height : (window.innerHeight || 600)))
      const dpr = Math.min(3, Math.max(1, window.devicePixelRatio || 1))
      const width = Math.max(1, Math.round(cssWidth * dpr))
      const height = Math.max(1, Math.round(cssHeight * dpr))
      if(this.canvas.width !== width || this.canvas.height !== height) {
        this.canvas.width = width
        this.canvas.height = height
        if(this.helperCanvas) {
          this.helperCanvas.width = width
          this.helperCanvas.height = height
        }
        // Repaint immediately after resizing the bitmap to avoid a blank/flicker frame.
        if(this.helperCanvas && this.context) {
          this.updateCanvas(true)
        }
      }
    },
    clear() {
      this.context.clearRect(0, 0, this.canvas.width, this.canvas.height)
      this.context.fillStyle = 'black'
      this.context.beginPath();
      this.context.rect(0, 0, this.canvas.width, this.canvas.height);
      this.context.closePath();
      this.context.fill();
    },
    drawLaneCoverTop() {
      const importedLayout = this.getImportedConfig() ? this.getPlayfieldLayout() : null
      let widthStart = importedLayout ? importedLayout.playfieldLeft : this.canvas.width / 2 - this.canvas.width * this.columnSize * this.keyMode / 2
      let widthLength = importedLayout ? importedLayout.playfieldWidth : this.canvas.width * this.columnSize * this.keyMode
      let gradientHeight = this.canvas.height * this.laneCoverTopFade
      let coverHeight = this.canvas.height * this.laneCoverTopPosition
      let gradient = this.context.createLinearGradient(0, coverHeight, 0, coverHeight + gradientHeight)
      gradient.addColorStop(0, "black");
      gradient.addColorStop(1, "transparent");

      this.context.fillStyle = 'black';
      this.context.fillRect(widthStart, 0, widthLength, coverHeight);

      this.context.fillStyle = gradient;
      this.context.fillRect(widthStart, coverHeight, widthLength, gradientHeight)
    },
    drawLaneCoverBottom() {
      const importedLayout = this.getImportedConfig() ? this.getPlayfieldLayout() : null
      let widthStart = importedLayout ? importedLayout.playfieldLeft : this.canvas.width / 2 - this.canvas.width * this.columnSize * this.keyMode / 2
      let widthLength = importedLayout ? importedLayout.playfieldWidth : this.canvas.width * this.columnSize * this.keyMode
      let gradientHeight = this.canvas.height * this.laneCoverBottomFade
      let coverHeight = this.canvas.height * this.laneCoverBottomPosition
      let gradient = this.context.createLinearGradient(0, this.canvas.height - coverHeight, 0, this.canvas.height - coverHeight - gradientHeight)
      gradient.addColorStop(0, "black");
      gradient.addColorStop(1, "transparent");

      this.context.fillStyle = 'black';
      this.context.fillRect(widthStart, this.canvas.height - coverHeight, widthLength, coverHeight);

      this.context.fillStyle = gradient;
      this.context.fillRect(widthStart, this.canvas.height - coverHeight - gradientHeight, widthLength, gradientHeight)
    },
    drawPaused() {
      this.context.font = (this.canvas.height * this.textSize).toFixed(0) + 'px Arial'
      this.context.fillStyle = 'white'
      this.context.textBaseline = 'middle'
      this.context.textAlign = 'center'
      this.context.fillText(this.$t('general.paused'), this.canvas.width / 2, this.canvas.height / 2)
    },
    drawOffsetChange() {
      this.context.font = (this.canvas.height * this.textSize).toFixed(0) + 'px Arial'
      this.context.fillStyle = 'white'
      this.context.textBaseline = 'top'
      this.context.textAlign = 'left'
      this.context.fillText(this.$t('general.newaudiooffset') + this.audioOffset.toFixed(0) + ' ms', this.margin * this.canvas.height, this.margin * this.canvas.height)
    },
    drawBackground() {
      this.context.globalAlpha = this.backgroundOpacity;
      const background = this.backgroundImage ? this.backgroundImage : this.webmaniaBackgroundImage
      if(background && (background.naturalWidth || background.width) > 0 && (background.naturalHeight || background.height) > 0) {
        const imageWidth = background.naturalWidth || background.width
        const imageHeight = background.naturalHeight || background.height
        const canvasWidth = this.canvas.width
        const canvasHeight = this.canvas.height
        const imageAspect = imageWidth / imageHeight
        const canvasAspect = canvasWidth / canvasHeight
        let drawWidth
        let drawHeight
        let drawX
        let drawY
        // Cover the canvas while preserving the image's aspect ratio.
        if(canvasAspect > imageAspect) {
          drawWidth = canvasWidth
          drawHeight = drawWidth / imageAspect
          drawX = 0
          drawY = (canvasHeight - drawHeight) / 2
        } else {
          drawHeight = canvasHeight
          drawWidth = drawHeight * imageAspect
          drawX = (canvasWidth - drawWidth) / 2
          drawY = 0
        }
        this.context.drawImage(background, drawX, drawY, drawWidth, drawHeight)
      }
      this.context.globalAlpha = 1.0;

      const importedLayout = this.getImportedConfig() ? this.getPlayfieldLayout() : null
      const laneLeft = importedLayout ? importedLayout.playfieldLeft : this.canvas.width / 2 - this.columnSize * this.keyMode * this.canvas.width / 2
      const laneWidth = importedLayout ? importedLayout.playfieldWidth : this.columnSize * this.keyMode * this.canvas.width
      this.context.fillStyle = 'black'
      this.context.beginPath();
      this.context.rect(laneLeft, 0, laneWidth, this.canvas.height);
      this.context.closePath();
      this.context.fill();
      /*} else {
        /*let now = Date.now()
        if(!this.lastFrameTime)
          this.lastFrameTime = now
        for(let particle of this.particles) {
          if(particle.heightPercentage >= 1) {
            particle.widthPercentage = Math.random()
            particle.sizePercentage = Math.random() * (this.maxParticleWidth - this.minParticleWidth) + this.minParticleWidth
            particle.heightPercentage = - (particle.sizePercentage * this.skinData.noteImages[particle.column].height / this.skinData.noteImages[particle.column].width)
            particle.speed = particle.sizePercentage * this.particleSpeedMultiplier
            particle.column = Math.floor(Math.random() * this.skinData.noteImages.length)
          } else {
            particle.heightPercentage += particle.speed * (now - this.lastFrameTime)
            this.particles.sort((a,b) => a.sizePercentage > b.sizePercentage ? 1 : -1)
            let maxParticleHeight = this.maxParticleWidth * this.skinData.noteImages[particle.column].height / this.skinData.noteImages[particle.column].width
            this.context.drawImage(
              this.skinData.noteImages[particle.column],
              particle.widthPercentage * (this.canvas.width + this.canvas.width * 2 * this.maxParticleWidth) - this.canvas.width * this.maxParticleWidth,
              particle.heightPercentage * (this.canvas.height + this.canvas.height * 2 * maxParticleHeight) - this.canvas.height * maxParticleHeight,
              particle.sizePercentage * this.canvas.width,
              particle.sizePercentage * this.canvas.height * this.skinData.noteImages[particle.column].height / this.skinData.noteImages[particle.column].width
            )
          }
        }
        this.lastFrameTime = now
      }*/
    },
    drawInfo() {
      let margin = this.canvas.height * this.margin
      this.context.font = (this.canvas.height * this.infoSize).toFixed(0) + 'px Arial'
      this.context.fillStyle = 'white'
      this.context.textBaseline = 'bottom'
      this.context.textAlign = 'left'
      const od = Number(this.timingWindows)
      const odText = Number.isFinite(od) ? (Number.isInteger(od) ? od.toFixed(0) : od.toFixed(2).replace(/0+$/, '').replace(/\.$/, '')) : '0'
      this.context.fillText('OD' + odText + ', ' + (this.songRate * this.difficulty.beatmap.bpm).toFixed(0) + 'bpm, ' + this.songRate.toFixed(2) + 'x', margin, this.canvas.height - margin)

    },
    drawSongMeter() {
      let margin = this.canvas.height * this.margin
      let now = this.getNow()
      let lineWidth = this.canvas.height * this.lineWidth
      let radius = this.canvas.height * this.songMeterSize / 2
      let timeElapsed = this.paused ? this.pauseStartTime - this.playStartTime : now - this.playStartTime
      let timeRatio = timeElapsed < 0 ? 0 : timeElapsed / this.length
      let radians = this.playStartTime == 0 || this.length == 0 ? 0 : 2 * Math.PI * timeRatio
      let accuracyHeight = this.showAccuracy ? this.accuracySize * this.canvas.height : 0

      this.context.fillStyle = '#1976d2'
      this.context.beginPath()
      this.context.moveTo(this.canvas.width - radius - lineWidth - margin, radius + lineWidth + margin + accuracyHeight)
      this.context.arc(this.canvas.width - radius - lineWidth - margin,radius + lineWidth + margin + accuracyHeight, radius, - Math.PI / 2, radians - Math.PI / 2)
      this.context.lineTo(this.canvas.width - radius - lineWidth - margin, radius + lineWidth + margin + accuracyHeight)
      this.context.closePath()
      this.context.fill()

      this.context.lineWidth = lineWidth;
      this.context.strokeStyle = 'white'
      this.context.stroke
      this.context.beginPath()
      this.context.arc(this.canvas.width - radius - lineWidth - margin, radius + lineWidth + margin + accuracyHeight, radius, 0, 2 * Math.PI)
      this.context.closePath()
      this.context.stroke()

    },
    drawCountdown() {
      let now = this.getNow()
      this.context.font = (this.canvas.height * this.textSize).toFixed(0) + 'px Arial'
      this.context.fillStyle = 'white'
      this.context.textBaseline = 'middle'
      this.context.textAlign = 'center'
      let playableHeight = this.canvas.height - (this.hitPosition * this.canvas.height)
      let screenTime = this.scrollSpeed
      this.context.fillText('3', this.canvas.width / 2, playableHeight - (this.countdownStartTime - now + (this.countdownTime * 1 / 4)) * playableHeight / screenTime)
      this.context.fillText('2', this.canvas.width / 2, playableHeight - (this.countdownStartTime - now + (this.countdownTime * 2 / 4)) * playableHeight / screenTime)
      this.context.fillText('1', this.canvas.width / 2, playableHeight - (this.countdownStartTime - now + (this.countdownTime * 3 / 4)) * playableHeight / screenTime)
    },
    drawLoading() {
      this.context.font = (this.canvas.height * this.textSize).toFixed(0) + 'px Arial'
      this.context.fillStyle = 'white'
      this.context.textBaseline = 'middle'
      this.context.textAlign = 'center'
      this.context.fillText(this.$t('general.loading'), this.canvas.width / 2, this.canvas.height / 2)
    },
    drawReady() {
      this.context.font = (this.canvas.height * this.textSize).toFixed(0) + 'px Arial'
      this.context.fillStyle = 'white'
      this.context.textBaseline = 'middle'
      this.context.textAlign = 'center'
      this.context.fillText(this.$t('general.pressanykey'), this.canvas.width / 2, this.canvas.height / 2)
    },
    drawSelectSong() {
      this.context.font = (this.canvas.height * this.textSize).toFixed(0) + 'px Arial'
      this.context.fillStyle = 'white'
      this.context.textBaseline = 'middle'
      this.context.textAlign = 'center'
      this.context.fillText(this.$t('general.pick'), this.canvas.width / 2, this.canvas.height / 2)
    },
    getImportedConfig() {
      if(!this.skinData || !this.skinData.imported) return null
      return this.skinData.config || null
    },
    getDefaultImportedConfig(keys) {
      const manifest = this.skinData && this.skinData.manifest
      const version = (manifest && Number.isFinite(manifest.versionNumber)) ? manifest.versionNumber : 2.7
      const count = Math.max(1, keys)
      const columnWidths = new Array(count).fill(48)
      const columnSpacings = new Array(Math.max(0, count - 1)).fill(0)
      const columnLineWidths = new Array(count + 1).fill(2)
      const minimumColumnWidth = 48
      const widthForNoteHeightScale = 0
      const explosionScales = new Array(count).fill(1)
      const holdNoteLightScales = new Array(count).fill(1)
      const leftColumnSpacings = new Array(count).fill(0)
      const rightColumnSpacings = new Array(count).fill(0)
      return {
        version,
        keys: count,
        columnWidths,
        columnSpacings,
        columnLineWidths,
        leftColumnSpacings,
        rightColumnSpacings,
        minimumColumnWidth,
        widthForNoteHeightScale,
        effectiveWidthForNoteHeightScale: minimumColumnWidth,
        lightingNWidths: new Array(count).fill(0),
        lightingLWidths: new Array(count).fill(0),
        explosionWidths: new Array(count).fill(0),
        holdNoteLightWidths: new Array(count).fill(0),
        explosionScales,
        holdNoteLightScales,
        lightFramePerSecond: 60,
        columnStart: 136,
        columnRight: 19,
        hitPosition: 124.8,
        lightPosition: 107.2,
        scorePosition: 480,
        comboPosition: 177.6,
        judgementLine: true,
        showJudgementLine: true,
        noteBodyStyle: version < 2.5 ? 0 : 3,
        configuredNoteBodyStyle: null,
        specialStyle: null,
        upsideDown: false,
        keysUnderNotes: false,
        separateScore: true,
        splitStages: false,
        stageSeparation: 40,
        barlineHeight: 1.2,
        comboBurstStyle: null,
        colours: {},
        imageLookups: {},
      }
    },
    isControlOverridden(name) {
      if(!this.importedBaseControls) return false
      return Object.prototype.hasOwnProperty.call(this.importedBaseControls, name) &&
        this[name] !== this.importedBaseControls[name]
    },
    getPlayfieldLayout() {
      const W = this.canvas ? this.canvas.width : 0
      const H = this.canvas ? this.canvas.height : 0
      const keys = Math.max(1, this.keyMode || 1)
      let unit = H / 768
      const cfg = this.getImportedConfig()
      if(cfg) {
        let widths = Array.isArray(cfg.columnWidths) && cfg.columnWidths.length > 0
          ? cfg.columnWidths.slice()
          : new Array(keys).fill(48)
        if(widths.length !== keys) {
          const resized = []
          for(let i = 0; i < keys; i++) {
            resized.push(widths.length > 0 ? (widths[Math.min(i, widths.length - 1)] || 0) : 48)
          }
          widths = resized
        }
        const spacings = []
        for(let i = 0; i < keys - 1; i++) {
          spacings.push(Array.isArray(cfg.columnSpacings) && i < cfg.columnSpacings.length
            ? (cfg.columnSpacings[i] || 0)
            : 0)
        }
        const totalUnits = widths.reduce((sum, value) => sum + value, 0) +
          spacings.reduce((sum, value) => sum + value, 0)
        // Fit the reference playfield into the canvas while preserving its aspect ratio.
        if(totalUnits > 0 && totalUnits * unit > W) {
          unit = W / totalUnits
        }
        let columnScale = unit
        if(this.isControlOverridden('columnSize')) {
          const targetWidth = Math.max(0, this.columnSize * W * keys)
          const baseWidth = totalUnits * unit
          if(baseWidth > 0) columnScale = unit * targetWidth / baseWidth
        }
        const scaledWidths = widths.map((value) => value * columnScale)
        const scaledSpacings = spacings.map((value) => value * columnScale)
        const totalWidth = scaledWidths.reduce((sum, value) => sum + value, 0) +
          scaledSpacings.reduce((sum, value) => sum + value, 0)
        const playfieldLeft = (W - totalWidth) / 2
        const columns = []
        let cursor = playfieldLeft
        for(let i = 0; i < keys; i++) {
          const width = scaledWidths[i]
          columns.push({
            index: i,
            x: cursor,
            width,
            leftSpacing: i === 0 ? 0 : scaledSpacings[i - 1] / 2,
            rightSpacing: i === keys - 1 ? 0 : scaledSpacings[i] / 2,
          })
          cursor += width + (i < keys - 1 ? scaledSpacings[i] : 0)
        }
        const hitPositionUnits = this.isControlOverridden('hitPosition')
          ? (this.hitPosition * 768)
          : (Number.isFinite(cfg.hitPosition) ? cfg.hitPosition : 124.8)
        const hitPosPx = hitPositionUnits * unit
        return {
          imported: true,
          unit,
          columnScale,
          keys,
          columns,
          playfieldLeft,
          playfieldWidth: totalWidth,
          playfieldRight: playfieldLeft + totalWidth,
          hitPosPx,
          hitLineY: H - hitPosPx,
        }
      }
      const laneWidth = this.columnSize * W
      const totalWidth = laneWidth * keys
      const playfieldLeft = (W - totalWidth) / 2
      const columns = []
      for(let i = 0; i < keys; i++) {
        columns.push({
          index: i,
          x: playfieldLeft + laneWidth * i,
          width: laneWidth,
          leftSpacing: 0,
          rightSpacing: 0,
        })
      }
      const hitPosPx = this.hitPosition * H
      return {
        imported: false,
        unit,
        columnScale: laneWidth / 48,
        keys,
        columns,
        playfieldLeft,
        playfieldWidth: totalWidth,
        playfieldRight: playfieldLeft + totalWidth,
        hitPosPx,
        hitLineY: H - hitPosPx,
      }
    },
    getConfigColour(key, fallback) {
      const cfg = this.getImportedConfig()
      if(cfg && cfg.colours && Array.isArray(cfg.colours[key])) {
        const colour = cfg.colours[key]
        return [colour[0], colour[1], colour[2], colour.length > 3 ? colour[3] : 255]
      }
      return fallback
    },
    getImportedLaneBackgroundColour(columnIndex) {
      const colour = this.getConfigColour('Colour' + (columnIndex + 1), [0, 0, 0, 255])
      let alpha = colour[3] / 255
      if(colour[3] === 0) alpha = 0
      else alpha = alpha * alpha
      // The lane is always backed by opaque black from drawBackground/clear.
      return [
        Math.round(colour[0] * alpha),
        Math.round(colour[1] * alpha),
        Math.round(colour[2] * alpha),
      ]
    },
    fillImportedNoteBacking(columnIndex, x, y, width, height) {
      if(!(width > 0 && height > 0)) return
      const colour = this.getImportedLaneBackgroundColour(columnIndex)
      this.context.save()
      this.context.fillStyle = `rgb(${colour[0]},${colour[1]},${colour[2]})`
      this.context.fillRect(x, y, width, height)
      this.context.restore()
    },
    getImportedBodySlice(image, neededRows) {
      const width = image.naturalWidth || image.width || 0
      const height = image.naturalHeight || image.height || 0
      if(!(width > 0 && height > 0)) return null
      if(height <= 2048) return image
      const rows = Math.min(height, Math.max(1, Math.ceil(neededRows)))
      if(image._wmBodySlice && image._wmBodySliceHeight >= rows) return image._wmBodySlice
      const targetHeight = Math.min(height, Math.max(512, Math.ceil(rows / 256) * 256))
      if(!image._wmBodySlice || image._wmBodySliceHeight < targetHeight) {
        const slice = document.createElement('canvas')
        slice.width = width
        slice.height = targetHeight
        const sliceContext = slice.getContext('2d')
        if(!sliceContext) return image
        sliceContext.drawImage(image, 0, 0, width, targetHeight, 0, 0, width, targetHeight)
        image._wmBodySlice = slice
        image._wmBodySliceHeight = targetHeight
      }
      return image._wmBodySlice
    },
    getImageDisplaySize(image) {
      if(!image) return { width: 0, height: 0 }
      const scale = image._wmDisplayScale || 1
      const width = (image.naturalWidth || image.width || 0) * scale
      const height = (image.naturalHeight || image.height || 0) * scale
      return { width, height }
    },
    getImageVisibleBounds(image) {
      if(!image) return null
      const width = image.naturalWidth || image.width || 0
      const height = image.naturalHeight || image.height || 0
      if(!(width > 0 && height > 0)) return null
      if(image._wmVisibleBounds) return image._wmVisibleBounds
      const fallback = { x: 0, y: 0, w: width, h: height }
      if(width > 2048 || height > 2048) return fallback
      try {
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const context = canvas.getContext('2d', { willReadFrequently: true }) || canvas.getContext('2d')
        if(!context) return fallback
        context.drawImage(image, 0, 0)
        const data = context.getImageData(0, 0, width, height).data
        let minX = width
        let minY = height
        let maxX = -1
        let maxY = -1
        for(let y = 0; y < height; y++) {
          const rowOffset = y * width * 4
          for(let x = 0; x < width; x++) {
            if(data[rowOffset + x * 4 + 3] > 8) {
              if(x < minX) minX = x
              if(x > maxX) maxX = x
              if(y < minY) minY = y
              if(y > maxY) maxY = y
            }
          }
        }
        if(maxX < minX || maxY < minY) return fallback
        const bounds = { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 }
        image._wmVisibleBounds = bounds
        return bounds
      } catch (err) {
        void err
        return fallback
      }
    },
    getComboCenter() {
      const W = this.canvas.width
      const H = this.canvas.height
      const cfg = this.getImportedConfig()
      if(cfg && !this.isControlOverridden('comboPosition')) {
        const comboUnits = Number.isFinite(cfg.comboPosition) ? cfg.comboPosition : 177.6
        const y = comboUnits * (H / 768)
        return { x: W / 2, y: this.upScroll ? H - y : y }
      }
      return { x: W / 2, y: H - this.comboPosition * H }
    },
    getJudgementCenterY() {
      const H = this.canvas.height
      const cfg = this.getImportedConfig()
      if(cfg && !this.isControlOverridden('judgementPosition')) {
        const scoreUnits = Number.isFinite(cfg.scorePosition) ? cfg.scorePosition : 480
        const y = scoreUnits * (H / 768)
        return this.upScroll ? H - y : y
      }
      return H - this.judgementPosition * H
    },
    withImportedUpScrollFlip(fn) {
      if(this.upScroll && !this.inFlippedCanvas) {
        const W = this.canvas.width
        const H = this.canvas.height
        this.context.save()
        this.context.translate(W / 2, H / 2)
        this.context.scale(1, -1)
        this.context.translate(-W / 2, -H / 2)
        try {
          fn()
        } finally {
          this.context.restore()
        }
        return
      }
      fn()
    },
    drawTintedImage(image, x, y, width, height, colour, alpha, composite) {
      if(!image || width <= 0 || height <= 0) return
      const ctx = this.context
      const r = colour ? colour[0] : 255
      const g = colour ? colour[1] : 255
      const b = colour ? colour[2] : 255
      const isWhite = r === 255 && g === 255 && b === 255
      ctx.save()
      if(composite) ctx.globalCompositeOperation = composite
      if(alpha != null) ctx.globalAlpha *= Math.max(0, Math.min(1, alpha))
      if(isWhite) {
        ctx.drawImage(image, x, y, width, height)
      } else {
        const imageWidth = image.naturalWidth || image.width || 1
        const imageHeight = image.naturalHeight || image.height || 1
        if(!this._tintCanvas) this._tintCanvas = document.createElement('canvas')
        const tint = this._tintCanvas
        tint.width = Math.max(1, Math.round(imageWidth))
        tint.height = Math.max(1, Math.round(imageHeight))
        const tctx = tint.getContext('2d')
        tctx.clearRect(0, 0, tint.width, tint.height)
        tctx.globalCompositeOperation = 'source-over'
        tctx.drawImage(image, 0, 0, tint.width, tint.height)
        tctx.globalCompositeOperation = 'source-in'
        tctx.fillStyle = `rgb(${r},${g},${b})`
        tctx.fillRect(0, 0, tint.width, tint.height)
        ctx.drawImage(tint, x, y, width, height)
      }
      ctx.restore()
    },
    drawStage(includeForeground = true) {
      if(!this.skinData || !this.skinData.imported) return
      const W = this.canvas.width
      const H = this.canvas.height
      const layout = this.getPlayfieldLayout()
      const cfg = this.getImportedConfig() || this.getDefaultImportedConfig(this.keyMode)
      const unit = layout.unit
      const playfieldLeft = layout.playfieldLeft
      const playfieldRight = layout.playfieldRight

      const drawSide = (image, sideSpace, isLeft) => {
        if(!image) return
        const size = this.getImageDisplaySize(image)
        if(!(size.width > 0 && size.height > 0)) return
        const aspect = size.width / size.height
        let height = H
        let width = height * aspect
        if(sideSpace > 0 && width > sideSpace) {
          width = sideSpace
          height = width / aspect
        }
        if(!(width > 0 && height > 0)) return
        const x = isLeft
          ? playfieldLeft - width + 0.05 * unit
          : playfieldRight - 0.05 * unit
        this.context.drawImage(image, x, H - height, width, height)
      }

      if(!this.skinData.stageLeftDisabled) {
        drawSide(this.skinData.stageLeftImage, playfieldLeft, true)
      }
      if(!this.skinData.stageRightDisabled) {
        drawSide(this.skinData.stageRightImage, W - playfieldRight, false)
      }

      const version = Number.isFinite(cfg.version) ? cfg.version : 2.7
      const lineTop = this.upScroll ? layout.hitPosPx : 0
      const lineBottom = this.upScroll ? H : layout.hitLineY
      const lineHeight = Math.max(0, lineBottom - lineTop)
      const columnLineColour = this.getConfigColour('ColourColumnLine', [255, 255, 255, 255])
      let columnLineAlpha = columnLineColour[3] / 255
      if(columnLineColour[3] === 0) columnLineAlpha = 0
      else columnLineAlpha = columnLineAlpha * columnLineAlpha

      for(let i = 0; i < layout.columns.length; i++) {
        const column = layout.columns[i]
        const backgroundColour = this.getConfigColour('Colour' + (i + 1), [0, 0, 0, 255])
        let backgroundAlpha = backgroundColour[3] / 255
        if(backgroundColour[3] === 0) backgroundAlpha = 0
        else backgroundAlpha = backgroundAlpha * backgroundAlpha
        if(backgroundAlpha > 0) {
          this.context.save()
          this.context.globalAlpha = backgroundAlpha
          this.context.fillStyle = `rgb(${backgroundColour[0]},${backgroundColour[1]},${backgroundColour[2]})`
          this.context.fillRect(column.x, 0, column.width, H)
          this.context.restore()
        }

        if(lineHeight > 0 && columnLineAlpha > 0) {
          const leftWidthUnits = Array.isArray(cfg.columnLineWidths) && i < cfg.columnLineWidths.length
            ? cfg.columnLineWidths[i]
            : 2
          const rightWidthUnits = Array.isArray(cfg.columnLineWidths) && i + 1 < cfg.columnLineWidths.length
            ? cfg.columnLineWidths[i + 1]
            : 2
          const leftWidth = leftWidthUnits * 0.740 * unit
          const rightWidth = rightWidthUnits * 0.740 * unit
          const isLast = i === layout.columns.length - 1
          const hasLeft = leftWidthUnits > 0
          const hasRight = ((rightWidthUnits > 0 && version >= 2.4) || isLast) && rightWidth > 0
          this.context.save()
          this.context.globalAlpha = columnLineAlpha
          this.context.fillStyle = `rgb(${columnLineColour[0]},${columnLineColour[1]},${columnLineColour[2]})`
          if(hasLeft) {
            this.context.fillRect(column.x, lineTop, leftWidth, lineHeight)
          }
          if(hasRight) {
            const shift = isLast ? 0.16 * unit : 0
            this.context.fillRect(column.x + column.width - rightWidth - shift, lineTop, rightWidth, lineHeight)
          }
          this.context.restore()
        }
      }

      if(includeForeground) this.drawStageForeground(layout)
    },
    drawStageForeground(layout) {
      if(!this.skinData || !this.skinData.imported || this.skinData.stageBottomDisabled) return
      const frames = this.skinData.stageBottomFrames
      if(!Array.isArray(frames) || frames.length === 0) return
      const now = this.getNow()
      const frameLength = 1000 / 60
      const frameIndex = Math.floor(now / frameLength) % frames.length
      const image = frames[frameIndex]
      if(!image) return
      const size = this.getImageDisplaySize(image)
      if(!(size.width > 0 && size.height > 0)) return
      const layoutInfo = layout || this.getPlayfieldLayout()
      const unit = layoutInfo.unit
      const scale = 1.6
      let width = size.width * scale * unit
      let height = size.height * scale * unit
      if(!(width > 0 && height > 0)) return
      const maxWidth = this.canvas.width
      const maxHeight = this.canvas.height
      if(width > maxWidth) {
        const factor = maxWidth / width
        width *= factor
        height *= factor
      }
      if(height > maxHeight) {
        const factor = maxHeight / height
        width *= factor
        height *= factor
      }
      const centerX = layoutInfo.playfieldLeft + layoutInfo.playfieldWidth / 2
      const y = this.upScroll ? 0 : this.canvas.height - height
      this.context.drawImage(image, centerX - width / 2, y, width, height)
    },
    drawHint() {
      if(this.skinData && this.skinData.imported) {
        if(this.skinData.hintDisabled) return
        const hintImage = this.skinData.hintImage
        if(!hintImage || !hintImage.width || !hintImage.height) return
        const layout = this.getPlayfieldLayout()
        if(!(layout.playfieldWidth > 0)) return
        const drawHintImported = () => {
          const hintWidth = layout.playfieldWidth
          const hintHeight = hintWidth * hintImage.height / hintImage.width
          const hitLineY = layout.hitLineY
          this.context.drawImage(
            hintImage,
            layout.playfieldLeft,
            hitLineY - hintHeight / 2,
            hintWidth,
            hintHeight
          )
          const cfg = this.getImportedConfig() || this.getDefaultImportedConfig(this.keyMode)
          const showLine = cfg.judgementLine !== false
          if(showLine) {
            const colour = this.getConfigColour('ColourJudgementLine', [255, 255, 255, 255])
            let colourAlpha = colour[3] / 255
            if(colour[3] === 0) colourAlpha = 1
            const alpha = 0.9 * colourAlpha
            const lineHeight = Math.max(1, layout.unit)
            this.context.save()
            this.context.globalAlpha *= alpha
            this.context.fillStyle = `rgb(${colour[0]},${colour[1]},${colour[2]})`
            this.context.fillRect(layout.playfieldLeft, hitLineY - lineHeight / 2, layout.playfieldWidth, lineHeight)
            this.context.restore()
          }
        }
        this.withImportedUpScrollFlip(drawHintImported)
        return
      }
      let hintImage = this.skinData.hintImage
      if(!hintImage || !hintImage.width || !hintImage.height) return
      let laneWidth = this.canvas.width * this.columnSize * this.keyMode
      let hintX = (this.canvas.width - laneWidth) / 2
      let hitLineY = this.canvas.height - (this.hitPosition * this.canvas.height)
      if(this.skinData.hintAspect) {
        let hintHeight = laneWidth * hintImage.height / hintImage.width
        this.context.drawImage(hintImage, hintX, hitLineY - (hintHeight / 2), laneWidth, hintHeight)
      } else {
        this.context.drawImage(
            hintImage,
            hintX,
            hitLineY - (hintImage.height / 2),
            laneWidth,
            hintImage.height)
      }
    },
    drawLighting() {
      if(this.skinData && this.skinData.imported) {
        this.withImportedUpScrollFlip(() => this.drawImportedLighting())
        return
      }
      let now = this.getNow()
      let laneWidth = this.columnSize * this.canvas.width
      let playfieldLeft = (this.canvas.width - (laneWidth * this.keyMode)) / 2
      for(let i = 0; i < this.keyBindings[this.keyMode].length ; i++) {
        if (!this.keysDown[i]) continue
        let lightingImage = this.skinData.noteColored ? this.skinData.lightingImage : this.skinData.lightingImages[i]
        if(!lightingImage || !lightingImage.width || !lightingImage.height) continue
        let lightingWidth = laneWidth
        let lightingHeight = lightingWidth * lightingImage.height / lightingImage.width
        this.context.drawImage(lightingImage,
        playfieldLeft + (lightingWidth * i),
        this.canvas.height - lightingHeight - (this.hitPosition * this.canvas.height),
        lightingWidth,
        lightingHeight)
      }
      void now
    },
    syncLightStates(now) {
      if(!Array.isArray(this.lightStates)) this.lightStates = []
      const keys = Math.max(1, this.keyMode || 1)
      for(let i = 0; i < keys; i++) {
        const down = !!(this.keysDown && this.keysDown[i])
        let state = this.lightStates[i]
        if(!state) {
          state = { down, pressTime: now, releaseTime: down ? null : now }
          this.lightStates[i] = state
          continue
        }
        if(state.down !== down) {
          state.down = down
          if(down) {
            state.pressTime = now
            state.releaseTime = null
          } else {
            state.releaseTime = now
          }
        }
      }
      return this.lightStates
    },
    drawImportedLighting() {
      if(!this.skinData) return
      const now = this.getNow()
      const H = this.canvas.height
      const layout = this.getPlayfieldLayout()
      const cfg = this.getImportedConfig() || this.getDefaultImportedConfig(this.keyMode)
      const unit = layout.unit
      const keys = Math.max(1, this.keyMode || 1)
      const states = this.syncLightStates(now)

      // Column stage lights.
      const stageLightFrames = Array.isArray(this.skinData.stageLightFrames) ? this.skinData.stageLightFrames : []
      const stageLightDisabled = !!this.skinData.stageLightDisabled
      if(!stageLightDisabled && stageLightFrames.length > 0) {
        const fps = (cfg.lightFramePerSecond > 0 ? cfg.lightFramePerSecond : 60)
        const frameLength = 1000 / fps
        const frameIndex = Math.floor(now / frameLength) % stageLightFrames.length
        const image = stageLightFrames[frameIndex]
        if(image) {
          const size = this.getImageDisplaySize(image)
          for(let i = 0; i < keys; i++) {
            const state = states[i]
            let alpha = 0
            let scaleY = 1
            if(state && state.down) {
              alpha = 1
              scaleY = 1
            } else if(state && state.releaseTime != null) {
              const t = Math.min(1, Math.max(0, (now - state.releaseTime) / 250))
              alpha = 1 - t
              scaleY = 1 - t
            }
            if(alpha <= 0) continue
            const column = layout.columns[i]
            if(!column) continue
            const colour = this.getConfigColour('ColourLight' + (i + 1), [255, 255, 255, 255])
            let colourAlpha = colour[3] / 255
            if(colour[3] === 0) colourAlpha = 1
            if(size.width > 0 && size.height > 0) {
              const dimensionScale = layout.columnScale || unit
              const drawWidth = column.width
              const drawHeight = size.height * dimensionScale * scaleY
              const lightUnits = Number.isFinite(cfg.lightPosition) ? cfg.lightPosition : 107.2
              const lightBottom = H - lightUnits * unit
              const x = column.x + (column.width - drawWidth) / 2
              const y = lightBottom - drawHeight
              this.drawTintedImage(image, x, y, drawWidth, drawHeight, colour, alpha * colourAlpha, 'source-over')
            }
          }
        }
      }

      const lightingN = this.skinData.lightingN || { frames: [], disabled: false }
      const lightingL = this.skinData.lightingL || { frames: [], disabled: false }
      const framesN = Array.isArray(lightingN.frames) ? lightingN.frames : []
      const framesL = Array.isArray(lightingL.frames) ? lightingL.frames : []
      const canN = !lightingN.disabled && !(lightingN.explicit && framesN.length === 0)
      const canL = !lightingL.disabled && !(lightingL.explicit && framesL.length === 0)
      this.removeOldEffects()
      const effects = this.onGoingEffects
      const effectColumns = new Set()
      if(effects && typeof effects.length === 'number') {
        for(let i = 0; i < effects.length; i++) {
          const item = effects.peekAt(i)
          if(item && item.startTime != null && now - item.startTime >= 0 && now - item.startTime <= 200) {
            effectColumns.add(item.id)
          }
        }
      }

      for(let i = 0; i < keys; i++) {
        const column = layout.columns[i]
        if(!column) continue
        const centerX = column.x + column.width / 2
        const hitLineY = layout.hitLineY
        const activeNote = this.notes && this.notes[i] ? this.getFirstActiveNote(this.notes[i]) : null
        const isLong = activeNote != null && activeNote.objectName == 'longnote' && activeNote.pressed

        // Hold note light.
        if(isLong && canL) {
          if(framesL.length > 0) {
            const frameLength = lightingL.frameLength > 0 ? lightingL.frameLength : Math.max(1000 / 60, 170 / framesL.length)
            const frameIndex = Math.floor(now / frameLength) % framesL.length
            const image = framesL[frameIndex]
            if(image) {
              const size = this.getImageDisplaySize(image)
              const scale = Array.isArray(lightingL.scales) && lightingL.scales[i] != null
                ? lightingL.scales[i]
                : (cfg.holdNoteLightScales && cfg.holdNoteLightScales[i] != null ? cfg.holdNoteLightScales[i] : 1)
              const dimensionScale = layout.columnScale || unit
              const drawWidth = size.width * scale * dimensionScale
              const drawHeight = size.height * scale * dimensionScale
              if(drawWidth > 0 && drawHeight > 0) {
                this.drawTintedImage(
                  image,
                  centerX - drawWidth / 2,
                  hitLineY - drawHeight / 2,
                  drawWidth,
                  drawHeight,
                  [255, 255, 255, 255],
                  1,
                  'lighter'
                )
              }
            }
          } else if(!lightingL.explicit && this.skinData.lightingImages && this.skinData.lightingImages[i]) {
            const image = this.skinData.lightingImages[i]
            const size = this.getImageDisplaySize(image)
            if(size.width > 0 && size.height > 0) {
              const drawWidth = column.width
              const drawHeight = drawWidth * size.height / size.width
              this.drawTintedImage(image, centerX - drawWidth / 2, hitLineY - drawHeight / 2, drawWidth, drawHeight, [255, 255, 255, 255], 1, 'lighter')
            }
          }
        }

        // Hit explosions and normal hit lighting.
        let drewExplosion = false
        if(effects && typeof effects.length === 'number' && framesN.length > 0 && canN) {
          for(let e = 0; e < effects.length; e++) {
            const item = effects.peekAt(e)
            if(!item || item.id !== i || item.startTime == null) continue
            const age = now - item.startTime
            if(age < 0 || age > 200) continue
            const frameLength = lightingN.frameLength > 0 ? lightingN.frameLength : Math.max(1000 / 60, 170 / framesN.length)
            const frameIndex = Math.min(framesN.length - 1, Math.max(0, Math.floor(age / frameLength)))
            const image = framesN[frameIndex]
            if(!image) continue
            const size = this.getImageDisplaySize(image)
            const scale = Array.isArray(lightingN.scales) && lightingN.scales[i] != null
              ? lightingN.scales[i]
              : (cfg.explosionScales && cfg.explosionScales[i] != null ? cfg.explosionScales[i] : 1)
            const dimensionScale = layout.columnScale || unit
            const drawWidth = size.width * scale * dimensionScale
            const drawHeight = size.height * scale * dimensionScale
            const alpha = age < 80 ? age / 80 : Math.max(0, 1 - (age - 80) / 120)
            if(drawWidth > 0 && drawHeight > 0) {
              this.drawTintedImage(image, centerX - drawWidth / 2, hitLineY - drawHeight / 2, drawWidth, drawHeight, [255, 255, 255, 255], alpha, 'lighter')
            }
            drewExplosion = true
          }
        }
        const isDown = !!(this.keysDown && this.keysDown[i])
        if(!drewExplosion && isDown && !effectColumns.has(i)) {
          if(canN && framesN.length > 0) {
            const frameLength = lightingN.frameLength > 0 ? lightingN.frameLength : Math.max(1000 / 60, 170 / framesN.length)
            const frameIndex = Math.floor(now / frameLength) % framesN.length
            const image = framesN[frameIndex]
            if(image) {
              const size = this.getImageDisplaySize(image)
              const scale = Array.isArray(lightingN.scales) && lightingN.scales[i] != null
                ? lightingN.scales[i]
                : (cfg.explosionScales && cfg.explosionScales[i] != null ? cfg.explosionScales[i] : 1)
              const dimensionScale = layout.columnScale || unit
              const drawWidth = size.width * scale * dimensionScale
              const drawHeight = size.height * scale * dimensionScale
              if(drawWidth > 0 && drawHeight > 0) {
                this.drawTintedImage(image, centerX - drawWidth / 2, hitLineY - drawHeight / 2, drawWidth, drawHeight, [255, 255, 255, 255], 1, 'lighter')
              }
            }
          } else if(canN && !lightingN.explicit && this.skinData.lightingImages && this.skinData.lightingImages[i]) {
            const image = this.skinData.lightingImages[i]
            const size = this.getImageDisplaySize(image)
            if(size.width > 0 && size.height > 0) {
              const drawWidth = column.width
              const drawHeight = drawWidth * size.height / size.width
              this.drawTintedImage(image, centerX - drawWidth / 2, hitLineY - drawHeight / 2, drawWidth, drawHeight, [255, 255, 255, 255], 1, 'lighter')
            }
          }
        }
      }
    },
    drawCombo() {
      if(this.combo == 0) return
      if(this.skinData.comboUseImages && this.skinData.comboGlyphs) {
        this.drawComboImages()
        return
      }
      this.context.font = (this.canvas.height * this.comboSize).toFixed(0) + 'px Arial'
      this.context.fillStyle = 'white'
      this.context.textBaseline = 'middle'
      this.context.textAlign = 'center'
      const center = this.skinData && this.skinData.imported
        ? this.getComboCenter()
        : { x: this.canvas.width / 2, y: this.canvas.height - this.canvas.height * this.comboPosition }
      this.context.fillText(this.combo.toFixed(0), center.x, center.y)
    },
    drawComboImages() {
      let comboString = this.combo.toFixed(0)
      let glyphs = this.skinData.comboGlyphs
      let commonHeight = this.skinData.comboCommonHeight > 0 ? this.skinData.comboCommonHeight : 1
      let targetHeight = this.canvas.height * this.comboSize
      let scale = targetHeight / commonHeight
      if(!(scale > 0)) return
      let overlap = (Number(this.skinData.comboOverlap) || 0) * scale
      let layout = []
      let totalWidth = 0
      for(let i = 0; i < comboString.length; i++) {
        let digit = parseInt(comboString[i], 10)
        let glyph = glyphs[digit]
        if(!glyph || !glyph.image || !glyph.crop || !glyph.crop.w || !glyph.crop.h) return
        const glyphScale = glyph.displayScale || 1
        let width = glyph.crop.w * glyphScale * scale
        let height = glyph.crop.h * glyphScale * scale
        layout.push({ glyph, width, height })
        totalWidth += width
      }
      totalWidth -= overlap * (layout.length - 1)
      const center = this.getComboCenter()
      let centerX = center.x
      let centerY = center.y
      let x = centerX - totalWidth / 2
      for(let i = 0; i < layout.length; i++) {
        let item = layout[i]
        let crop = item.glyph.crop
        this.context.drawImage(
          item.glyph.image,
          crop.x,
          crop.y,
          crop.w,
          crop.h,
          x,
          centerY - item.height / 2,
          item.width,
          item.height)
        x += item.width - overlap
      }
    },
    drawJudgement() {
      const difference = this.getNow() - this.lastHitTime
      if(this.skinData && this.skinData.imported) {
        if(!(difference >= 0 && difference <= 220)) return
        const judgementImage = this.skinData.judgementImages[this.lastJudgement]
        if(!judgementImage || !judgementImage.width || !judgementImage.height) return
        const isMiss = this.lastJudgement === 5
        let animScale = 1
        let rotation = 0
        if(isMiss) {
          animScale = difference < 100 ? 1.2 - 0.2 * (difference / 100) : 1
          const seed = Math.sin((this.lastHitTime || 0) * 0.0137) * 43758.5453
          rotation = (seed - Math.floor(seed) - 0.5) * 11.46
        } else if(difference < 40) {
          animScale = 0.8 + 0.2 * (difference / 40)
        } else if(difference < 80) {
          animScale = 0.85 - 0.15 * ((difference - 40) / 40)
        } else if(difference < 180) {
          animScale = 0.7
        } else {
          animScale = 0.7 - 0.3 * ((difference - 180) / 40)
        }
        const bounce = this.judgementBounce * Math.max(0, 1 - difference / this.judgementEffectTime)
        const baseHeight = this.canvas.height * this.judgementSize
        const judgementHeight = baseHeight * animScale * (1 + bounce)
        const judgementWidth = judgementHeight * judgementImage.width / judgementImage.height
        let alpha = 1
        if(difference < 20) alpha = difference / 20
        else if(difference > 180) alpha = Math.max(0, 1 - (difference - 180) / 40)
        const centerY = this.getJudgementCenterY()
        this.context.save()
        this.context.globalAlpha *= alpha
        this.context.translate(this.canvas.width / 2, centerY)
        if(rotation) this.context.rotate(rotation * Math.PI / 180)
        this.context.drawImage(judgementImage, -judgementWidth / 2, -judgementHeight / 2, judgementWidth, judgementHeight)
        this.context.restore()
        return
      }
      if(difference < this.judgementTime) {
        let judgementImage = this.skinData.judgementImages[this.lastJudgement]
        if(!judgementImage || !judgementImage.width || !judgementImage.height) return
        let judgementHeight = Math.max(this.canvas.height * this.judgementSize * (1 + this.judgementBounce) - difference / this.judgementEffectTime * (this.canvas.height * this.judgementSize * (1 + this.judgementBounce) - this.canvas.height * this.judgementSize), this.canvas.height * this.judgementSize)
        let judgementWidth = judgementHeight * judgementImage.width / judgementImage.height
        this.context.drawImage(
          judgementImage,
          (this.canvas.width / 2) - (judgementWidth / 2),
          this.canvas.height - (this.judgementPosition * this.canvas.height) - (judgementHeight / 2),
          judgementWidth,
          judgementHeight)
      }
    },
    drawEffects() {
      if(this.skinData && this.skinData.imported) return
      let now = this.getNow()
      this.context.globalCompositeOperation = 'screen'
      this.removeOldEffects()
      for(let i = 0; i < this.onGoingEffects.length; i++) {
        let difference = now - this.onGoingEffects.peekAt(i).startTime
        let index = Math.floor((difference / this.effectTime) * this.skinData.effectImages.length )
        this.context.drawImage(
          this.skinData.effectImages[index],
          this.onGoingEffects.peekAt(i).id * (this.canvas.width * this.columnSize) + (this.canvas.width * this.columnSize / 2) - this.canvas.width * this.effectSize + ((this.canvas.width - (this.canvas.width * this.columnSize * this.keyMode)) / 2),
          this.canvas.height - (this.hitPosition * this.canvas.height) - this.canvas.width * this.effectSize,
          this.canvas.width * this.effectSize * 2,
          this.canvas.width * this.effectSize * 2)
      }
      this.context.globalCompositeOperation = 'source-over'
    },
    drawReceptors() {
      if(this.skinData && this.skinData.imported) {
        this.withImportedUpScrollFlip(() => this.drawImportedReceptors())
        return
      }
      let receptorWidth = this.columnSize * this.canvas.width
      let hitLineY = this.canvas.height - (this.hitPosition * this.canvas.height)
      for(let i = 0; i < this.keyBindings[this.keyMode].length ; i++) {
        let receptorImage = this.skinData.noteColored ? this.skinData.receptorImage : this.skinData.receptorImages[i]
        let receptorDownImage = this.skinData.noteColored ? this.skinData.receptorDownImage : this.skinData.receptorDownImages[i]
        let activeReceptor = this.keysDown[i] ? receptorDownImage : receptorImage
        let receptorHeight = receptorWidth * activeReceptor.height / activeReceptor.width
        let receptorStartX = ((this.canvas.width - (receptorWidth * this.keyMode)) / 2) + (receptorWidth * i)
        let receptorStartY = hitLineY - (receptorHeight / 2)

        this.context.save()
        this.context.translate(receptorStartX + receptorWidth / 2, receptorStartY + receptorHeight / 2);
        if(this.upScroll)
          this.context.scale(1, -1)
        if(this.skinData.rotate)
          this.context.rotate(this.skinData.rotate[this.keyMode][i])
        this.context.translate(-receptorStartX - receptorWidth / 2, -receptorStartY - receptorHeight / 2);

        this.context.drawImage(
          activeReceptor,
          receptorStartX,
          receptorStartY,
          receptorWidth,
          receptorHeight
        )

        this.context.restore()
      }
    },
    drawImportedReceptorBackings() {
      if(!this.skinData || !this.skinData.imported) return
      const now = this.getNow()
      const layout = this.getPlayfieldLayout()
      const states = this.syncLightStates(now)
      for(let i = 0; i < layout.columns.length; i++) {
        const column = layout.columns[i]
        if(!column) continue
        const upImage = this.skinData.receptorImages ? this.skinData.receptorImages[i] : null
        const downImage = this.skinData.receptorDownImages ? this.skinData.receptorDownImages[i] : null
        const isDown = !!(this.keysDown && this.keysDown[i])
        const state = states[i]
        const showDown = isDown || !!(state && state.releaseTime != null && (now - state.releaseTime) < 80)
        const activeImage = showDown ? (downImage || upImage) : upImage
        if(!activeImage || !activeImage.width || !activeImage.height) continue
        const size = this.getImageDisplaySize(activeImage)
        if(!(size.width > 0 && size.height > 0)) continue
        const dimensionScale = layout.columnScale || layout.unit
        const receptorWidth = column.width
        const receptorHeight = size.height * dimensionScale
        const imageWidth = activeImage.naturalWidth || activeImage.width || 1
        const imageHeight = activeImage.naturalHeight || activeImage.height || 1
        const bounds = this.getImageVisibleBounds(activeImage) || { x: 0, y: 0, w: imageWidth, h: imageHeight }
        const centerRatioX = (bounds.x + bounds.w / 2) / imageWidth
        const centerRatioY = (bounds.y + bounds.h / 2) / imageHeight
        const receptorStartX = column.x + column.width / 2 - centerRatioX * receptorWidth
        const receptorStartY = layout.hitLineY - centerRatioY * receptorHeight
        this.fillImportedNoteBacking(i, receptorStartX, receptorStartY, receptorWidth, receptorHeight)
      }
    },
    drawImportedReceptors() {
      if(!this.skinData) return
      const now = this.getNow()
      const layout = this.getPlayfieldLayout()
      const states = this.syncLightStates(now)
      const keys = layout.columns.length
      for(let i = 0; i < keys; i++) {
        const column = layout.columns[i]
        if(!column) continue
        const upImage = this.skinData.receptorImages ? this.skinData.receptorImages[i] : null
        const downImage = this.skinData.receptorDownImages ? this.skinData.receptorDownImages[i] : null
        const isDown = !!(this.keysDown && this.keysDown[i])
        const state = states[i]
        const showDown = isDown || !!(state && state.releaseTime != null && (now - state.releaseTime) < 80)
        const activeImage = showDown ? (downImage || upImage) : upImage
        if(!activeImage || !activeImage.width || !activeImage.height) continue
        const size = this.getImageDisplaySize(activeImage)
        if(!(size.width > 0 && size.height > 0)) continue
        const dimensionScale = layout.columnScale || layout.unit
        const receptorWidth = column.width
        // Legacy key sprites keep their native texture height and stretch to the column width.
        const receptorHeight = size.height * dimensionScale
        const imageWidth = activeImage.naturalWidth || activeImage.width || 1
        const imageHeight = activeImage.naturalHeight || activeImage.height || 1
        const bounds = this.getImageVisibleBounds(activeImage) || { x: 0, y: 0, w: imageWidth, h: imageHeight }
        const centerRatioX = (bounds.x + bounds.w / 2) / imageWidth
        const centerRatioY = (bounds.y + bounds.h / 2) / imageHeight
        // Align the visible artwork itself to the hit line rather than the transparent image padding.
        const receptorStartX = column.x + column.width / 2 - centerRatioX * receptorWidth
        const receptorStartY = layout.hitLineY - centerRatioY * receptorHeight
        this.context.save()
        if(this.skinData.rotate && this.skinData.rotate[this.keyMode]) {
          this.context.translate(receptorStartX + receptorWidth / 2, receptorStartY + receptorHeight / 2)
          this.context.rotate(this.skinData.rotate[this.keyMode][i])
          this.context.translate(-receptorStartX - receptorWidth / 2, -receptorStartY - receptorHeight / 2)
        }
        this.context.drawImage(activeImage, receptorStartX, receptorStartY, receptorWidth, receptorHeight)
        this.context.restore()
      }
    },
    isHoldFrozen(note, difference) {
      if(!note || note.objectName !== 'longnote' || !note.pressed || !(difference < 0)) return false
      const headOk = note.headJudged === undefined ? true : (note.headJudged && note.headJudgement !== 5)
      return !!(headOk && !note.bodyBroken)
    },
    drawNotes() {
      if(this.skinData && this.skinData.imported) {
        this.withImportedUpScrollFlip(() => this.drawImportedNotes())
        return
      }
      let now = this.getNow()
      let playableHeight = this.canvas.height - (this.hitPosition * this.canvas.height)
      let screenTime = this.scrollSpeed //miliseconds that will appear on screen
      let noteWidth = this.columnSize * this.canvas.width
      for(let column = 0; column < this.notes.length; column++) {
        for(let i = 0; i < this.notes[column].length; i++) {
          let note = this.notes[column].peekAt(i)
          if(!note || note.completed) continue
          let difference = this.paused ? this.playStartTime + this.visualOffset + note.startTime - this.pauseStartTime : this.playStartTime + this.visualOffset + note.startTime - now
          if(difference < screenTime) {
            let noteImage = this.skinData.noteColored ? (this.skinData.noteImages[note.timing] != null ? this.skinData.noteImages[note.timing] : this.skinData.noteImages[16]) : this.skinData.noteImages[column]
            let noteHeight = noteWidth * noteImage.height / noteImage.width

            if(note.objectName == 'longnote') {
              let lnBodyImage = this.skinData.noteColored ? this.skinData.lnBodyImage : this.skinData.lnBodyImages[column]
              let lnCapImage = this.skinData.noteColored ? this.skinData.lnCapImage : this.skinData.lnCapImages[column]
              let lnHeadImage = noteImage
              if(!this.skinData.noteColored) {
                if(this.skinData.lnHeadImages && this.skinData.lnHeadImages[column])
                  lnHeadImage = this.skinData.lnHeadImages[column]
                if(this.skinData.lnTailImages && this.skinData.lnTailImages[column])
                  lnCapImage = this.skinData.lnTailImages[column]
              }
              let capDifference = this.paused ? this.playStartTime + this.visualOffset + note.endTime - this.pauseStartTime : this.playStartTime + this.visualOffset + note.endTime - now
              let capHeight = noteWidth * lnCapImage.height / lnCapImage.width
              let pressedBodyHeight = capDifference * playableHeight / screenTime
              let bodyHeight = (capDifference - difference) * playableHeight / screenTime

              this.helperContext.clearRect(0, 0, this.helperCanvas.width, this.helperCanvas.height)
              
              this.helperContext.drawImage( // longnote body
                lnBodyImage,
                ((this.canvas.width - (noteWidth * this.keyMode)) / 2) + (noteWidth * column),
                playableHeight - (difference * playableHeight / screenTime) - bodyHeight,
                noteWidth,
                this.isHoldFrozen(note, difference) ? pressedBodyHeight : bodyHeight,
              )
              this.helperContext.drawImage( // longnote cap
                lnCapImage,
                ((this.canvas.width - (noteWidth * this.keyMode)) / 2) + (noteWidth * column),
                playableHeight - (capDifference * playableHeight / screenTime) - capHeight / 2,
                noteWidth,
                capHeight,
              )

              let noteStartX = ((this.canvas.width - (noteWidth * this.keyMode)) / 2) + (noteWidth * column)
              let noteStartY = this.isHoldFrozen(note, difference) ? playableHeight - (noteHeight / 2) : playableHeight - (difference * playableHeight / screenTime) - (noteHeight / 2)

              this.helperContext.save()
              this.helperContext.translate(noteStartX + noteWidth / 2, noteStartY + noteHeight / 2);
              if(this.upScroll)
                this.helperContext.scale(1, -1)
              if(this.skinData.rotate)
                this.helperContext.rotate(this.skinData.rotate[this.keyMode][column])
              this.helperContext.translate(-noteStartX - noteWidth / 2, -noteStartY - noteHeight / 2);
              
              this.helperContext.drawImage( // longnote head
                lnHeadImage,
                noteStartX,
                noteStartY,
                noteWidth,
                noteHeight,
              )

              this.helperContext.restore()
              
              if(note.missed) {
                this.context.globalAlpha = 0.5
              }
              this.context.drawImage(this.helperCanvas, 0, 0, this.canvas.width, this.canvas.height)
              this.context.globalAlpha = 1.0
            } else {
              let noteStartX = ((this.canvas.width - (noteWidth * this.keyMode)) / 2) + (noteWidth * column)
              let noteStartY = playableHeight - (difference * playableHeight / screenTime) - (noteHeight / 2)

              this.context.save()
              this.context.translate(noteStartX + noteWidth / 2, noteStartY + noteHeight / 2);
              if(this.upScroll)
                this.context.scale(1, -1)
              if(this.skinData.rotate)
                this.context.rotate(this.skinData.rotate[this.keyMode][column])
              this.context.translate(-noteStartX - noteWidth / 2, -noteStartY - noteHeight / 2);

              this.context.drawImage( //regular note
                noteImage,
                noteStartX,
                noteStartY,
                noteWidth,
                noteHeight,
              )

              this.context.restore()
            }
          } else {
            break
          }
        }
      }
    },
    drawImportedNotes() {
      if(!this.skinData || !this.notes) return
      const now = this.getNow()
      const layout = this.getPlayfieldLayout()
      const cfg = this.getImportedConfig() || this.getDefaultImportedConfig(this.keyMode)
      const unit = layout.unit
      const playableHeight = layout.hitLineY
      const screenTime = this.scrollSpeed
      if(!(screenTime > 0) || !(playableHeight > 0)) return
      const noteHeightScaleUnits = cfg.effectiveWidthForNoteHeightScale > 0
        ? cfg.effectiveWidthForNoteHeightScale
        : (cfg.minimumColumnWidth > 0 ? cfg.minimumColumnWidth : 48)
      const noteHeightScale = noteHeightScaleUnits * (layout.columnScale || unit)
      const noteBodyStyle = cfg.noteBodyStyle != null ? cfg.noteBodyStyle : 0
      const ctx = this.context

      for(let column = 0; column < this.notes.length; column++) {
        const columnInfo = layout.columns[column]
        if(!columnInfo) continue
        const columnX = columnInfo.x
        const noteWidth = columnInfo.width
        if(!(noteWidth > 0)) continue
        const entries = []
        for(let i = 0; i < this.notes[column].length; i++) {
          const note = this.notes[column].peekAt(i)
          if(!note || note.completed) continue
          const difference = this.paused
            ? this.playStartTime + this.visualOffset + note.startTime - this.pauseStartTime
            : this.playStartTime + this.visualOffset + note.startTime - now
          if(difference >= screenTime) break
          const timeY = playableHeight - (difference * playableHeight / screenTime)
          const noteImage = this.skinData.noteImages ? this.skinData.noteImages[column] : null
          if(note.objectName == 'longnote') {
            const lnBodyImage = this.skinData.lnBodyImages ? this.skinData.lnBodyImages[column] : null
            const lnCapImage = (this.skinData.lnTailImages && this.skinData.lnTailImages[column]) ||
              (this.skinData.lnCapImages && this.skinData.lnCapImages[column]) || null
            const lnHeadImage = (this.skinData.lnHeadImages && this.skinData.lnHeadImages[column]) || noteImage || null
            const capDifference = this.paused
              ? this.playStartTime + this.visualOffset + note.endTime - this.pauseStartTime
              : this.playStartTime + this.visualOffset + note.endTime - now
            const tailHeight = lnCapImage
              ? noteHeightScale * (lnCapImage.height / lnCapImage.width)
              : 0
            const headHeight = lnHeadImage
              ? noteHeightScale * (lnHeadImage.height / lnHeadImage.width)
              : 0
            const frozen = this.isHoldFrozen(note, difference)
            const headCenterY = frozen ? playableHeight : timeY
            const tailTimeY = playableHeight - (capDifference * playableHeight / screenTime)
            // Legacy note sprites align their bottom edge to the scroll position, so
            // heads/tails with different image heights have their centres offset.
            const tailCenterY = tailTimeY + (headHeight - tailHeight) / 2
            const bodyTop = tailCenterY
            const bodyHeight = Math.max(0, headCenterY - bodyTop)
            entries.push({
              type: 'longnote',
              lnBodyImage,
              lnCapImage,
              lnHeadImage,
              tailHeight,
              headHeight,
              bodyTop,
              bodyHeight,
              capY: tailCenterY - tailHeight / 2,
              headY: headCenterY - headHeight / 2,
              missedAlpha: note.missed ? 0.5 : 1,
            })
          } else {
            if(!noteImage || !noteImage.width || !noteImage.height) continue
            const noteHeight = noteHeightScale * (noteImage.height / noteImage.width)
            entries.push({
              type: 'note',
              noteImage,
              noteStartY: timeY - noteHeight / 2,
              noteHeight,
            })
          }
        }
        // Mask the hint/judgement line behind all notes in a separate pass so note
        // backings never erase previously drawn artwork (such as LN bodies).
        for(const entry of entries) {
          if(entry.type === 'longnote') {
            if(entry.lnBodyImage && entry.bodyHeight > 0) {
              this.fillImportedNoteBacking(column, columnX, entry.bodyTop, noteWidth, entry.bodyHeight)
            }
            if(entry.lnCapImage && entry.tailHeight > 0) {
              this.fillImportedNoteBacking(column, columnX, entry.capY, noteWidth, entry.tailHeight)
            }
            if(entry.lnHeadImage && entry.headHeight > 0) {
              this.fillImportedNoteBacking(column, columnX, entry.headY, noteWidth, entry.headHeight)
            }
          } else {
            this.fillImportedNoteBacking(column, columnX, entry.noteStartY, noteWidth, entry.noteHeight)
          }
        }
        for(const entry of entries) {
          if(entry.type === 'longnote') {
            const {
              lnBodyImage, lnCapImage, lnHeadImage,
              tailHeight, headHeight, bodyTop, bodyHeight, capY, headY, missedAlpha,
            } = entry
            if(lnBodyImage && bodyHeight > 0) {
              ctx.save()
              ctx.globalAlpha *= missedAlpha
              if(noteBodyStyle === 0) {
                ctx.drawImage(lnBodyImage, columnX, bodyTop, noteWidth, bodyHeight)
              } else {
                // LegacyBodyPiece's non-stretch mode stretches the body texture to at least
                // 32800 stage units and clips it to the hold note bounds. Draw only the
                // visible source slice and use a cropped cache for huge body textures so
                // Canvas2D doesn't re-process 40000px images every frame.
                const drawHeight = Math.max(bodyHeight, 32800 * unit)
                const imageWidth = lnBodyImage.naturalWidth || lnBodyImage.width || 0
                const imageHeight = lnBodyImage.naturalHeight || lnBodyImage.height || 0
                if(imageWidth > 0 && imageHeight > 0) {
                  const scaleY = imageHeight / drawHeight
                  const visibleTop = Math.max(0, bodyTop)
                  const visibleBottom = Math.min(this.canvas.height, bodyTop + bodyHeight)
                  const destHeight = visibleBottom - visibleTop
                  if(destHeight > 0) {
                    const sourceY = (visibleTop - bodyTop) * scaleY
                    const sourceHeight = Math.min(imageHeight - sourceY, destHeight * scaleY)
                    if(sourceHeight > 0) {
                      const neededRows = Math.ceil(sourceY + sourceHeight) + 1
                      const sourceImage = this.getImportedBodySlice(lnBodyImage, neededRows)
                      if(sourceImage) {
                        ctx.drawImage(
                          sourceImage,
                          0,
                          sourceY,
                          imageWidth,
                          sourceHeight,
                          columnX,
                          visibleTop,
                          noteWidth,
                          destHeight
                        )
                      }
                    }
                  }
                }
              }
              ctx.restore()
            }
            if(lnCapImage && tailHeight > 0) {
              ctx.save()
              ctx.globalAlpha *= missedAlpha
              if(!(cfg.version < 2.5)) {
                // Tail pieces are vertically flipped relative to heads/notes.
                ctx.translate(columnX + noteWidth / 2, capY + tailHeight / 2)
                ctx.scale(1, -1)
                ctx.translate(-columnX - noteWidth / 2, -(capY + tailHeight / 2))
              }
              ctx.drawImage(lnCapImage, columnX, capY, noteWidth, tailHeight)
              ctx.restore()
            }
            if(lnHeadImage && headHeight > 0) {
              ctx.save()
              ctx.globalAlpha *= missedAlpha
              if(this.skinData.rotate && this.skinData.rotate[this.keyMode]) {
                ctx.translate(columnX + noteWidth / 2, headY + headHeight / 2)
                ctx.rotate(this.skinData.rotate[this.keyMode][column])
                ctx.translate(-columnX - noteWidth / 2, -headY - headHeight / 2)
              }
              ctx.drawImage(lnHeadImage, columnX, headY, noteWidth, headHeight)
              ctx.restore()
            }
          } else {
            const { noteImage, noteStartY, noteHeight } = entry
            ctx.save()
            if(this.skinData.rotate && this.skinData.rotate[this.keyMode]) {
              ctx.translate(columnX + noteWidth / 2, noteStartY + noteHeight / 2)
              ctx.rotate(this.skinData.rotate[this.keyMode][column])
              ctx.translate(-columnX - noteWidth / 2, -noteStartY - noteHeight / 2)
            }
            ctx.drawImage(noteImage, columnX, noteStartY, noteWidth, noteHeight)
            ctx.restore()
          }
        }
      }
    },
    drawFps() {
      let margin = this.canvas.height * this.margin
      this.lastFps.push(this.getNow())
      if(this.lastFps.length == 1) {
        return
      }
      this.context.font = (this.canvas.height * this.fpsSize).toFixed(0) + 'px Arial'
      this.context.fillStyle = 'red'
      this.context.textBaseline = 'bottom'
      this.context.textAlign = 'right'
      this.context.fillText((1000.0 * this.lastFps.length / (this.lastFps.peekBack() - this.lastFps.peekFront())).toFixed(0), this.canvas.width - margin, this.canvas.height - margin)
      if(this.lastFps.length > 100) {
        this.lastFps.shift()
      }
    },
    drawOffset() {
      let now = this.getNow()
      while(this.lastOffsets.peekFront() != null && now - this.lastOffsets.peekFront().startTime >= this.offsetChangeTime) {
        this.lastOffsets.shift()
      }

      let offsetSizeX = this.canvas.width * this.offsetSizeX
      let offsetSizeY = this.canvas.height * this.offsetSizeY

      let maxOffset = this.getTimingWindow(4)
      let blueWidth = offsetSizeX * this.getTimingWindow(1) / maxOffset / 2
      let greenWidth = offsetSizeX * this.getTimingWindow(3) / maxOffset / 2 - blueWidth
      let yellowWidth = offsetSizeX / 2 - greenWidth - blueWidth

      this.context.fillStyle = 'rgba(0,0,0,0.5)' //black
      this.context.beginPath();
      this.context.rect(this.canvas.width / 2 - offsetSizeX / 2, this.canvas.height - offsetSizeY, offsetSizeX, offsetSizeY);
      this.context.closePath();
      this.context.fill();

      this.context.fillStyle = '#2ebbe6' //blue
      this.context.beginPath();
      this.context.rect(this.canvas.width / 2 - blueWidth , this.canvas.height - offsetSizeY * 0.625, 2 * blueWidth, offsetSizeY * 0.25);
      this.context.closePath();
      this.context.fill();

      this.context.fillStyle = '#53e80a' //green
      this.context.beginPath();
      this.context.rect(this.canvas.width / 2 - blueWidth - greenWidth, this.canvas.height - offsetSizeY * 0.625, greenWidth, offsetSizeY * 0.25);
      this.context.closePath();
      this.context.fill();
      this.context.beginPath();
      this.context.rect(this.canvas.width / 2 + blueWidth, this.canvas.height - offsetSizeY * 0.625, greenWidth, offsetSizeY * 0.25);
      this.context.closePath();
      this.context.fill();

      this.context.fillStyle = '#dead50' //yellow
      this.context.beginPath();
      this.context.rect(this.canvas.width / 2 - offsetSizeX / 2, this.canvas.height - offsetSizeY * 0.625, yellowWidth, offsetSizeY * 0.25);
      this.context.closePath();
      this.context.fill();
      this.context.beginPath();
      this.context.rect(this.canvas.width / 2 + blueWidth + greenWidth, this.canvas.height - offsetSizeY * 0.625, yellowWidth, offsetSizeY * 0.25);
      this.context.closePath();
      this.context.fill();

      this.context.fillStyle = 'white' //white 5%
      this.context.beginPath();
      this.context.rect(this.canvas.width / 2 - 1.5, this.canvas.height - offsetSizeY, 3, offsetSizeY);
      this.context.closePath();
      this.context.fill();

      this.context.globalCompositeOperation = 'screen'

      for(let i = 0; i < this.lastOffsets.length; i++) {
        let offset = this.lastOffsets.peekAt(i).offset
        let offsetWidth = (offset + maxOffset) / (maxOffset * 2) * offsetSizeX

        this.context.fillStyle = this.getOffsetColor(offset)

        this.context.beginPath();
        this.context.rect(this.canvas.width / 2 - offsetSizeX / 2 - 1.5 + offsetWidth, this.canvas.height - offsetSizeY, 3, offsetSizeY);
        this.context.closePath();
        this.context.fill();
      }

      this.context.globalCompositeOperation ='source-over'
    },
    getOffsetColor(offset) {
      let x = this.getJudgement(offset)
      if(x == null) return 'rgba(222, 173, 80, 1)'
      if(x < 2) return 'rgba(46, 187, 230, 1)'
      if(x < 4) return 'rgba(83, 232, 10, 1)'
      return 'rgba(222, 173, 80, 1)'
    },
    drawAccuracy() {
      let margin = this.canvas.height * this.margin
      this.context.font = (this.canvas.height * this.accuracySize).toFixed(0) + 'px Arial'
      this.context.fillStyle = 'white'
      this.context.textBaseline = 'top'
      this.context.textAlign = 'right'
      this.context.fillText(this.totalAccuracy == 0 ? '100.00%' : (this.accuracy / this.totalAccuracy * 100).toFixed(2) + '%', this.canvas.width - margin, margin)
    },
    drawJudgements() {
      let margin = this.canvas.width * this.margin
      this.context.font = (this.canvas.height * this.judgementsSize).toFixed(0) + 'px Arial'
      this.context.fillStyle = 'white'
      this.context.textBaseline = 'top'
      this.context.textAlign = 'left'
      let judgementHeight = this.judgementsSize * this.canvas.height
      let startHeight = (this.canvas.height / 2) - (3 * judgementHeight)
      for(let i = 0; i < 6; i++) {
        let judgementImage = this.skinData.judgementImages[i]
        if(!judgementImage || !judgementImage.width || !judgementImage.height) continue
        let judgementWidth = judgementHeight * judgementImage.width / judgementImage.height
        this.context.drawImage( //regular note
              judgementImage,
              margin,
              startHeight + judgementHeight * i,
              judgementWidth,
              judgementHeight,
        )
        this.context.fillText(this.judgements[i], judgementWidth + 2 * margin, startHeight + judgementHeight * i)
      }
    },
    removeOldEffects() {
      let queue = this.onGoingEffects
      let screenTime = this.effectTime
      let now = this.getNow()
      while(queue.peekFront() != null && now - queue.peekFront().startTime >= screenTime) {
        queue.shift()
      }
    },
    addNotes() {
      let now = this.getNow()
      let init = this.lastNoteAddedTime
      let offset = now - this.lastNoteAddedTime + 30000
      if(offset > 30000) {
        init = now
        offset = 30000
      }
      for(let i = init + (60000 / (this.bpm * 4)); i < init + offset; i += (60000 / (this.bpm * 4)) ) {
        if(this.keyMode == 1 < 3 || this.lastColumns == null) {
          this.lastColumns = []
          let column = Math.floor((Math.random() * this.keyMode))
          this.notes[column].push({ startTime: i })
          this.lastNoteAddedTime = i
          this.lastColumns.push(column)
        } else if(this.keyMode == 4) {
          let availableNumbers = Array.from(Array(this.keyMode).keys()).filter((i) => !this.lastColumns.includes(i))
          if(this.patternIndex == 1)
            this.lastColumns = []
          for(let j = 0; j < this.pattern[this.patternIndex]; j++) {
            let column = Math.floor(Math.random() * availableNumbers.length)
            this.notes[availableNumbers[column]].push({ startTime: i, endTime: i + 60000 / (this.bpm * 4) })
            this.lastNoteAddedTime = i
            this.lastColumns.push(availableNumbers[column])
            availableNumbers.splice(column, 1)
          }
          this.patternIndex = (this.patternIndex + 1) % this.pattern.length
        } else {
          let availableNumbers = Array.from(Array(this.keyMode).keys()).filter((i) => !this.lastColumns.includes(i))
          this.lastColumns = []
          let column = Math.floor(Math.random() * availableNumbers.length)
          this.notes[availableNumbers[column]].push({ startTime: i })
          this.lastNoteAddedTime = i
          this.lastColumns.push(availableNumbers[column])
        }
      }
    },
    getFirstActiveNote(queue) {
      if(!queue) return null
      for(let i = 0; i < queue.length; i++) {
        const note = queue.peekAt(i)
        if(note && !note.completed) {
          return note
        }
      }
      return null
    },
    checkMisses() {
      const now = this.getNow()
      const relative = now - this.playStartTime
      const okWindow = this.getTimingWindow(3)
      const mehWindow = this.getTimingWindow(4)
      const tailAutoMissWindow = mehWindow * 1.5
      for(let column = 0; column < this.notes.length; column++) {
        const queue = this.notes[column]
        if(!queue) continue
        let guard = 0
        while(queue.length > 0 && guard++ < 1000) {
          const note = queue.peekFront()
          if(!note || note.completed) {
            queue.shift()
            continue
          }
          if(note.objectName === 'longnote') {
            let changed = false
            if(!note.headJudged && relative - note.startTime > mehWindow) {
              note.headJudged = true
              note.headJudgement = 5
              note.headMissed = true
              note.missed = true
              this.recordBasicJudgement(column, 5, -mehWindow, now, { effect: false, pushOffset: false })
              changed = true
            }
            if(!note.tailJudged && relative - note.endTime > tailAutoMissWindow) {
              note.tailJudged = true
              note.tailJudgement = 5
              note.tailMissed = true
              note.missed = true
              this.recordBasicJudgement(column, 5, -tailAutoMissWindow, now, { effect: false, pushOffset: false })
              this.judgeHoldBody(note, false)
              note.holding = false
              note.pressed = false
              note.completed = true
              this.cleanupColumnQueue(column)
              continue
            }
            if(!changed) break
            break
          } else {
            if(relative - note.startTime > okWindow) {
              queue.shift()
              this.recordBasicJudgement(column, 5, -okWindow, now, { effect: false, pushOffset: false })
              continue
            }
            break
          }
        }
      }
    },
    breakCombo() {
      this.combo = 0
      this.judgements[5] += 1
      this.totalAccuracy += this.getAccuracy(0)
    },
    getAccuracy(judgement) {
      // osu!mania stable (ScoreV1) accuracy: 300g and 300 both give 100%.
      switch(judgement) {
        case 0:
          return 300
        case 1:
          return 300
        case 2:
          return 200
        case 3:
          return 100
        case 4:
          return 50
        case 5:
          return 0
      }
      return 0
    },
    getTimingWindow(judgement) {
      // osu!mania stable (non-lazer) hit windows, including stable's floor + 0.5 rounding.
      let od = Number(this.timingWindows)
      if(!Number.isFinite(od)) od = 0
      od = Math.max(0, Math.min(10, od))
      const invertedOd = Math.max(0, Math.min(10, 10 - od))
      switch(judgement) {
        case 0:
          return Math.floor(16) + 0.5
        case 1:
          return Math.floor(34 + 3 * invertedOd) + 0.5
        case 2:
          return Math.floor(67 + 3 * invertedOd) + 0.5
        case 3:
          return Math.floor(97 + 3 * invertedOd) + 0.5
        case 4:
          return Math.floor(121 + 3 * invertedOd) + 0.5
        case 5:
          return Math.floor(158 + 3 * invertedOd) + 0.5
      }
      return 0
    },
    getJudgement(timing, multiplier = 1) {
      const absTiming = Math.abs(timing)
      const missWindow = this.getTimingWindow(5) * multiplier
      const okWindow = this.getTimingWindow(3) * multiplier
      // Stable: pressing before the MISS window opens does nothing.
      if(absTiming > missWindow) return null
      // Stable has no late MEH/MISS hit windows; notes auto-miss after the OK window.
      if(timing > okWindow) return null
      for(let i = 0; i < 5; i++) {
        if(absTiming <= this.getTimingWindow(i) * multiplier) {
          return i
        }
      }
      // Early hits between the MEH and MISS windows are misses.
      return timing < 0 ? 5 : null
    },
    clearNotes() {
      for(var queue of this.notes) {
        queue.clear()
      }
    },
    processFpsChange() {
      clearInterval(this.gameLoopInterval)
      this.gameLoopInterval = setInterval(this.updateCanvas, 1000.0 / this.fps)
      this.lastFps.clear()
    },
    processSkinChange() {
      this.loadSkin()
    },
    processKeyModeChange() {
      this.loadKeyMode()
      this.processSkinChange()
    },
    processFullScreen() {
      let target = this.$el || this.canvas
      if(target.webkitRequestFullScreen) {
        target.webkitRequestFullScreen()
      } else if(target.requestFullscreen) {
        target.requestFullscreen()
      }
    },
    processVolumeChange() {
      Howler.volume(this.volume)
    },
    processReset() {
      this.processSkinChange()
      this.processKeyModeChange()
      this.processFpsChange()
      this.processVolumeChange()
    },
    processLoadSong(event) {
      if(event.restart && this.difficulty == null) return
      if(this.startSongTimeout != null) {
        clearTimeout(this.startSongTimeout)
        this.startSongTimeout = null
      }
      this.loadId++
      let loadId = this.loadId
      this.combo = 0
      this.accuracy = 0
      this.totalAccuracy = 0
      this.judgements = [0,0,0,0,0,0,0]
      this.playing = false
      this.paused = false
      this.showSkipButton = false
      this.loading = true
      this.difficulty = event.detail
      this.keyMode = event.detail.beatmap.keys
      if(event.detail.image) {
        this.backgroundImage = new Image()
        this.backgroundImage.src = event.detail.image
      } else {
        this.backgroundImage = null
      }
      const timingWindows = Number(event.detail.timingWindows)
      this.timingWindows = Number.isFinite(timingWindows) ? timingWindows : 0
      this.songRate = event.detail.songRate
      this.length = event.detail.beatmap.length * 1000 / this.songRate
      this.notes = []
      let minNoteStartTime = Infinity
      for(let i = 0; i < event.detail.beatmap.keys; i++) {
        this.notes.push(new Queue())
      }
      for(let note of event.detail.beatmap.notes) {
        let startTime = (note.startTime + (event.detail.beatmap.offset || 0)) / this.songRate
        if(startTime < minNoteStartTime)
          minNoteStartTime = startTime
        this.notes[note.key].push({
          startTime: startTime,
          endTime: (note.endTime + (event.detail.beatmap.offset || 0)) / this.songRate ,
          hitSound: note.hitSound,
          objectName: note.objectName,
          timing: note.timing,
        })
      }
      this.firstNoteTime = minNoteStartTime < Infinity ? minNoteStartTime : null
      this.hasSkipped = false
      this.showSkipButton = false
      let scratchNotes = []
      if(this.keyMode == 8 && event.detail.mods.noscratch) {
        this.keyMode = 7
        scratchNotes = this.notes[0]
        this.notes[0] = this.notes[1]
        this.notes[1] = this.notes[2]
        this.notes[2] = this.notes[3]
        this.notes[3] = this.notes[4]
        this.notes[4] = this.notes[5]
        this.notes[5] = this.notes[6]
        this.notes[6] = this.notes[7]
        this.notes.pop()
      } else {
        if(this.keyMode == 8 && this.bmsStyle == 'bmsright') {
          this.bmsLeft = false
          let temp = this.notes[0]
          this.notes[0] = this.notes[7]
          this.notes[7] = temp
        } else {
          this.bmsLeft = true
        }
      }
      if(event.detail.mods.mirror) {
        this.notes = this.notes.reverse(this.notes)
      }
      if(event.detail.mods.random) {
        this.shuffle(this.notes)
      }
      this.processKeyModeChange()
      if(event.restart) {
        for(let hitSound of Object.values(this.hitSounds)) {
          if(hitSound == null) continue
          hitSound.stop()
          hitSound.seek(0)
        }
        for(let timeSound of this.timeSounds) {
          timeSound.start = false
          timeSound.id = null
        }
        if(Howler.usingWebAudio && Howler.ctx && Howler.ctx.state === 'suspended') {
          Howler.ctx.resume().catch(() => {})
        }
        this.startSong()
      } else {
        for(let hitSound of Object.values(this.hitSounds)) {
          if(hitSound == null) continue
          hitSound.unload()
        }
        this.hitSounds = {}
        this.timeSounds = []
        this.mainTimeSound = null

        // Only load sounds used by the selected difficulty. A large archive
        // can contain sounds for every difficulty, and waiting for all of
        // them makes the song take much longer to start.
        let usedHitSounds = event.detail.beatmap.hitSoundsFilenames != null
          ? new Set(event.detail.beatmap.hitSoundsFilenames)
          : null
        if(usedHitSounds != null) {
          if(event.detail.beatmap.timeSounds != null) {
            for(let timeSound of event.detail.beatmap.timeSounds)
              usedHitSounds.add(timeSound.name)
          }
          if(event.detail.beatmap.audioFilename != null)
            usedHitSounds.add(event.detail.beatmap.audioFilename)
        }

        let hitSoundFormats = event.detail.hitSoundFormats || {}
        let mainAudioName = event.detail.beatmap.audioFilename
        // Stream long main songs instead of decoding hundreds of MB of PCM into Web Audio.
        const useHtml5MainAudio = this.length > 3 * 60 * 1000
        for(let hitSound of Object.entries(event.detail.hitSounds)) {
          if(hitSound[1] == null || (usedHitSounds != null && !usedHitSounds.has(hitSound[0])))
            continue
          // Object URLs have no file extension, so Howler needs the format.
          let format = hitSoundFormats[hitSound[0]]
          if(format == null) {
            let extension = hitSound[0].match(/\.([a-zA-Z0-9]+)$/)
            if(extension != null)
              format = extension[1].toLowerCase()
          }
          const isMainAudio = mainAudioName != null && hitSound[0] === mainAudioName
          const useHtml5 = useHtml5MainAudio && isMainAudio
          let howl = new Howl({
            src: [hitSound[1]],
            rate: this.songRate,
            format: format != null ? [format] : undefined,
            html5: useHtml5,
          })
          if(useHtml5) {
            this.disableHtml5PitchPreservation(howl)
          }
          howl.once('loaderror', () => {
            if(this.hitSounds[hitSound[0]] === howl)
              this.hitSounds[hitSound[0]] = null
          })
          this.hitSounds[hitSound[0]] = howl
        }
        for(let timeSound of event.detail.beatmap.timeSounds) {
          if(this.hitSounds[timeSound.name] == null) continue
          let localTimeSound = {
            start: false,
            startTime: timeSound.startTime,
            name: timeSound.name,
            id: null,
          }
          this.timeSounds.push(localTimeSound)
        }
        for(let i = 0; i < scratchNotes.length; i++) {
          if(scratchNotes.peekAt(i).hitSound != null && this.hitSounds[scratchNotes.peekAt(i).hitSound] != null)
            this.timeSounds.push({
              start: false,
              startTime: scratchNotes.peekAt(i).startTime * this.songRate,
              name: scratchNotes.peekAt(i).hitSound,
              id: null,
            })
        }
        this.timeSounds.sort((a,b) => a.startTime - b.startTime)

        this.mainTimeSound = mainAudioName != null
          ? (this.timeSounds.find((ts) => ts.name === mainAudioName && this.hitSounds[ts.name] != null) || null)
          : null

        let started = false
        let startWhenReady = () => {
          if(started || this.loadId != loadId) return
          started = true
          if(Howler.usingWebAudio && Howler.ctx && Howler.ctx.state === 'suspended') {
            let resumed = false
            let finish = () => {
              if(!resumed && this.loadId == loadId) {
                resumed = true
                this.startSong()
              }
            }
            Howler.ctx.resume().then(finish).catch(finish)
            setTimeout(finish, 200)
            return
          }
          this.startSong()
        }
        let pendingSounds = Object.values(this.hitSounds).filter((howl) => howl != null && howl.state() === 'loading')
        if(pendingSounds.length === 0) {
          startWhenReady()
        } else {
          let remaining = pendingSounds.length
          let onSoundDone = () => {
            remaining--
            if(remaining <= 0) {
              startWhenReady()
            }
          }
          for(let howl of pendingSounds) {
            howl.once('load', onSoundDone)
            howl.once('loaderror', onSoundDone)
          }
          this.startSongTimeout = setTimeout(startWhenReady, 15000)
        }
      }
    },
    disableHtml5PitchPreservation(howl) {
      if(!howl) return
      const apply = (id) => {
        const sound = id != null && typeof howl._soundById === 'function'
          ? howl._soundById(id)
          : null
        const node = sound && sound._node
        if(!node) return
        if('preservesPitch' in node) node.preservesPitch = false
        if('mozPreservesPitch' in node) node.mozPreservesPitch = false
        if('webkitPreservesPitch' in node) node.webkitPreservesPitch = false
      }
      if(Array.isArray(howl._sounds)) {
        for(const sound of howl._sounds) apply(sound._id)
      }
      howl.on('load', () => {
        if(Array.isArray(howl._sounds)) {
          for(const sound of howl._sounds) apply(sound._id)
        }
      })
      howl.on('play', apply)
      howl.on('rate', apply)
    },
    startSong() {
      if(this.startSongTimeout != null) {
        clearTimeout(this.startSongTimeout)
        this.startSongTimeout = null
      }
      if(this.playing) return
      this._lastHtml5AudioPos = null
      this._lastHtml5SeekTime = null
      let now = this.getNow()
      let leadInTime = Math.max(this.countdownTime, (this.difficulty && this.difficulty.beatmap && this.difficulty.beatmap.audioLeadIn) || 0)
      this.loading = false
      this.playing = true
      this.hasSkipped = false
      this.showSkipButton = false
      this.playStartTime = now + leadInTime
      this.pauseStartTime = 0
      this.countdownStartTime = now + (leadInTime - this.countdownTime)
    },
    loadSkin() {
      const requestedSkin = this.skin
      const token = ++this.skinLoadToken

      if(Object.prototype.hasOwnProperty.call(info.skins, requestedSkin)) {
        releaseLoadedImportedSkin()
        this.importedBaseSkinId = null
        this.importedBaseControls = null
        this.loadBuiltInSkin(requestedSkin)
        return
      }

      // Keep a usable built-in fallback while the imported skin loads.
      this.loadBuiltInSkin('arrows')

      const cachedRuntime = getLoadedImportedSkin(requestedSkin)
      if(cachedRuntime) {
        this.applyImportedSkin(cachedRuntime)
        return
      }

      loadImportedSkinRuntime(requestedSkin).then((runtime) => {
        if(token !== this.skinLoadToken || requestedSkin !== this.skin) return
        if(!runtime) return
        this.applyImportedSkin(runtime)
      }).catch(() => {})
    },
    getBuiltInModeData(skinId, skinmode) {
      const skin = info.skins[skinId] || info.skins.arrows
      const direct = skin[skinmode]
      if(direct) return direct

      const count = typeof skinmode === 'number' && Number.isFinite(skinmode) && skinmode > 0
        ? Math.floor(skinmode)
        : Math.max(1, this.keyMode || 4)
      let base = null
      for(const candidate of [10, 7, 4, 1]) {
        if(skin[candidate]) {
          base = skin[candidate]
          break
        }
      }
      if(!base) {
        base = Object.values(skin).find((value) => value && Array.isArray(value.noteImages))
      }
      if(!base) {
        base = {
          lightingImages: [],
          lnBodyImages: [],
          lnCapImages: [],
          noteImages: [],
          receptorDownImages: [],
          receptorImages: [],
        }
      }
      const fill = (array) => {
        if(!Array.isArray(array) || array.length === 0) return []
        return Array.from({ length: count }, (_, index) => array[index % array.length])
      }
      return {
        lightingImages: fill(base.lightingImages),
        lnBodyImages: fill(base.lnBodyImages),
        lnCapImages: fill(base.lnCapImages),
        noteImages: fill(base.noteImages),
        receptorDownImages: fill(base.receptorDownImages),
        receptorImages: fill(base.receptorImages),
      }
    },
    loadBuiltInSkin(skinId) {
      const skin = info.skins[skinId] || info.skins.arrows
      this.skinData = {}

      if(skin.noteColored) {
        this.skinData.noteColored = true

        this.skinData.lightingImage = new Image()
        this.skinData.lightingImage.src = skin.lightingImage

        this.skinData.receptorImage = new Image()
        this.skinData.receptorImage.src = skin.receptorImage

        this.skinData.receptorDownImage = new Image()
        this.skinData.receptorDownImage.src = skin.receptorDownImage

        this.skinData.lnBodyImage = new Image()
        this.skinData.lnBodyImage.src = skin.lnBodyImage

        this.skinData.lnCapImage = new Image()
        this.skinData.lnCapImage.src = skin.lnCapImage

        this.skinData.noteImages = {}

        if(skin.rotate) {
          this.skinData.rotate = skin.rotate
        }
        let infoImages = Object.entries(skin.noteImages)
        for(let i = 0; i < infoImages.length; i++) {
          this.skinData.noteImages[infoImages[i][0]] = new Image()
          this.skinData.noteImages[infoImages[i][0]].src = infoImages[i][1]
        }

      } else {
        let skinmode = this.keyMode
        if(skinmode == 8) {
          switch(this.bmsStyle) {
            case 'bmsnone':
              break;
            case 'bmsleft':
              skinmode = this.bmsStyle
              break;
            case 'bmsright':
              skinmode = this.bmsStyle
              break;
          }
          if(this.playing) {
            if(this.bmsLeft && skinmode == 'bmsright') {
              this.bmsLeft = false
              let temp = this.notes[0]
              this.notes[0] = this.notes[7]
              this.notes[7] = temp
            }
            else if(!this.bmsLeft && skinmode != 'bmsright') {
              this.bmsLeft = true
              let temp = this.notes[0]
              this.notes[0] = this.notes[7]
              this.notes[7] = temp
            }
          }
        }
        const modeData = this.getBuiltInModeData(skinId, skinmode)

        this.skinData.lightingImages = Array.from({length: modeData.lightingImages.length}, () => new Image())
        for(let i = 0; i < this.skinData.lightingImages.length; i++) {
          this.skinData.lightingImages[i].src = modeData.lightingImages[i]
        }

        this.skinData.receptorImages = Array.from({length: modeData.receptorImages.length}, () => new Image())
        for(let i = 0; i < this.skinData.receptorImages.length; i++) {
          this.skinData.receptorImages[i].src = modeData.receptorImages[i]
        }

        this.skinData.receptorDownImages = Array.from({length: modeData.receptorDownImages.length}, () => new Image())
        for(let i = 0; i < this.skinData.receptorDownImages.length; i++) {
          this.skinData.receptorDownImages[i].src = modeData.receptorDownImages[i]
        }

        this.skinData.lnBodyImages = Array.from({length: modeData.lnBodyImages.length}, () => new Image())
        for(let i = 0; i < this.skinData.lnBodyImages.length; i++) {
          this.skinData.lnBodyImages[i].src = modeData.lnBodyImages[i]
        }

        this.skinData.lnCapImages = Array.from({length: modeData.lnCapImages.length}, () => new Image())
        for(let i = 0; i < this.skinData.lnCapImages.length; i++) {
          this.skinData.lnCapImages[i].src = modeData.lnCapImages[i]
        }

        this.skinData.noteImages = Array.from({length: modeData.noteImages.length}, () => new Image())
        for(let i = 0; i < this.skinData.noteImages.length; i++) {
          this.skinData.noteImages[i].src = modeData.noteImages[i]
        }
      }

      this.skinData.hintImage = new Image()
      this.skinData.hintImage.src = skin.hintImage

      this.skinData.judgementImages = Array.from({length: skin.judgementImages.length}, () => new Image())
      for(let i = 0; i < this.skinData.judgementImages.length; i++) {
        this.skinData.judgementImages[i].src = skin.judgementImages[i]
      }

      this.skinData.effectImages = Array.from({length: skin.effectImages.length}, () => new Image())
      for(let i = 0; i < this.skinData.effectImages.length; i++) {
        this.skinData.effectImages[i].src = skin.effectImages[i]
      }
    },
    applyImportedSkin(runtime) {
      if(!runtime || !runtime.manifest || !this.skinData) return
      const manifest = runtime.manifest
      const assets = runtime.assets || {}
      const skinData = this.skinData
      skinData.manifest = manifest
      const mode = manifest.modes && manifest.modes[this.keyMode]
      const modeAssets = mode && mode.assets ? mode.assets : {}
      const modeConfig = mode && mode.config ? mode.config : this.getDefaultImportedConfig(this.keyMode)
      const disabled = modeAssets.disabled || {}

      const imageFor = (assetId) => {
        if(!assetId) return null
        const image = assets[assetId]
        if(!image || typeof image !== 'object') return null
        const width = image.naturalWidth || image.width || 0
        const height = image.naturalHeight || image.height || 0
        return width > 0 && height > 0 ? image : null
      }
      const fallbackAt = (array, index) => {
        if(!Array.isArray(array) || array.length === 0) return null
        return array[index] || array[index % array.length] || array[array.length - 1] || null
      }

      const baseNoteImages = Array.isArray(skinData.noteImages) ? skinData.noteImages.slice() : []
      const baseLnBodies = Array.isArray(skinData.lnBodyImages) ? skinData.lnBodyImages.slice() : []
      const baseLnCaps = Array.isArray(skinData.lnCapImages) ? skinData.lnCapImages.slice() : []
      const baseReceptors = Array.isArray(skinData.receptorImages) ? skinData.receptorImages.slice() : []
      const baseReceptorDowns = Array.isArray(skinData.receptorDownImages) ? skinData.receptorDownImages.slice() : []

      const importedNotes = Array.isArray(modeAssets.notes) ? modeAssets.notes : []
      const importedHeads = Array.isArray(modeAssets.noteHeads) ? modeAssets.noteHeads : []
      const importedBodies = Array.isArray(modeAssets.lnBodies) ? modeAssets.lnBodies : []
      const importedTails = Array.isArray(modeAssets.lnTails) ? modeAssets.lnTails : []
      const importedReceptors = Array.isArray(modeAssets.receptors) ? modeAssets.receptors : []
      const importedReceptorsDown = Array.isArray(modeAssets.receptorDowns) ? modeAssets.receptorDowns : []
      const disabledNotes = Array.isArray(disabled.notes) ? disabled.notes : []
      const disabledHeads = Array.isArray(disabled.noteHeads) ? disabled.noteHeads : []
      const disabledBodies = Array.isArray(disabled.lnBodies) ? disabled.lnBodies : []
      const disabledTails = Array.isArray(disabled.lnTails) ? disabled.lnTails : []
      const disabledReceptors = Array.isArray(disabled.receptors) ? disabled.receptors : []
      const disabledReceptorsDown = Array.isArray(disabled.receptorDowns) ? disabled.receptorDowns : []

      const columns = Math.max(1, this.keyMode)
      const noteImages = []
      const lnHeadImages = []
      const lnTailImages = []
      const lnBodyImages = []
      const receptorImages = []
      const receptorDownImages = []
      for(let i = 0; i < columns; i++) {
        const importedNote = imageFor(importedNotes[i])
        const importedHead = imageFor(importedHeads[i])
        const importedBody = imageFor(importedBodies[i])
        const importedTail = imageFor(importedTails[i])
        const importedReceptor = imageFor(importedReceptors[i])
        const importedReceptorDown = imageFor(importedReceptorsDown[i])
        const noteDisabled = !!disabledNotes[i]
        const headDisabled = !!disabledHeads[i]
        const bodyDisabled = !!disabledBodies[i]
        const tailDisabled = !!disabledTails[i]
        const receptorDisabled = !!disabledReceptors[i]
        const receptorDownDisabled = !!disabledReceptorsDown[i]
        const baseNote = noteDisabled ? null : fallbackAt(baseNoteImages, i)
        const baseBody = (bodyDisabled || noteDisabled) ? null : fallbackAt(baseLnBodies, i)
        const baseCap = (tailDisabled || noteDisabled) ? null : fallbackAt(baseLnCaps, i)
        const baseReceptor = receptorDisabled ? null : fallbackAt(baseReceptors, i)
        const baseReceptorDown = (receptorDownDisabled || receptorDisabled) ? null : fallbackAt(baseReceptorDowns, i)

        const note = importedNote || baseNote
        const head = importedHead || importedNote || (headDisabled ? null : baseNote)
        const tail = importedTail || importedHead || importedNote || baseCap || baseNote
        const body = importedBody || baseBody || note
        const receptor = importedReceptor || baseReceptor
        const receptorDown = importedReceptorDown || baseReceptorDown || ((receptorDownDisabled || receptorDisabled) ? null : receptor)

        noteImages.push(note)
        lnHeadImages.push(head)
        lnTailImages.push(tail)
        lnBodyImages.push(body)
        receptorImages.push(receptor)
        receptorDownImages.push(receptorDown)
      }
      skinData.noteImages = noteImages
      skinData.lnHeadImages = lnHeadImages
      skinData.lnTailImages = lnTailImages
      skinData.lnBodyImages = lnBodyImages
      skinData.lnCapImages = lnTailImages
      skinData.receptorImages = receptorImages
      skinData.receptorDownImages = receptorDownImages

      // Pre-crop huge LN body textures once at skin load instead of hitching on first LN.
      const prewarmedBodies = new Set()
      for(const image of lnBodyImages) {
        if(!image || prewarmedBodies.has(image)) continue
        prewarmedBodies.add(image)
        const height = image.naturalHeight || image.height || 0
        if(height > 2048) {
          this.getImportedBodySlice(image, Math.min(height, 1024))
        }
      }

      const buildLighting = (type) => {
        const spec = modeAssets[type] || {}
        const specDisabled = !!spec.disabled || !!disabled[type]
        const explicit = !!spec.explicit
        const frames = (specDisabled || (explicit && !(Array.isArray(spec.frames) && spec.frames.length > 0)))
          ? []
          : (Array.isArray(spec.frames) ? spec.frames.map(imageFor).filter(Boolean) : [])
        const fps = Number(modeConfig.lightFramePerSecond)
        return {
          frames,
          disabled: specDisabled,
          explicit,
          widths: Array.isArray(spec.widths) ? spec.widths : [],
          scales: Array.isArray(spec.scales)
            ? spec.scales
            : (type === 'lightingN' ? modeConfig.explosionScales : modeConfig.holdNoteLightScales),
          columnWidths: Array.isArray(modeConfig.columnWidths) ? modeConfig.columnWidths : [],
          fps: Number.isFinite(fps) && fps > 0 ? fps : 60,
          frameLength: Number(spec.frameLength) > 0
            ? Number(spec.frameLength)
            : (frames.length > 0 ? Math.max(1000 / 60, 170 / frames.length) : 1000 / 60),
        }
      }
      skinData.lightingN = buildLighting('lightingN')
      skinData.lightingL = buildLighting('lightingL')

      const stageLeftDisabled = !!(modeAssets.stageLeftDisabled || disabled.stageLeft)
      const stageRightDisabled = !!(modeAssets.stageRightDisabled || disabled.stageRight)
      const stageBottomDisabled = !!(modeAssets.stageBottomDisabled || disabled.stageBottom)
      const stageLightDisabled = !!(modeAssets.stageLightDisabled || disabled.stageLight)
      skinData.stageLeftDisabled = stageLeftDisabled
      skinData.stageRightDisabled = stageRightDisabled
      skinData.stageBottomDisabled = stageBottomDisabled
      skinData.stageLightDisabled = stageLightDisabled
      skinData.stageLeftImage = stageLeftDisabled ? null : imageFor(modeAssets.stageLeft)
      skinData.stageRightImage = stageRightDisabled ? null : imageFor(modeAssets.stageRight)
      let stageBottomFrames = []
      if(!stageBottomDisabled) {
        const frameIds = Array.isArray(modeAssets.stageBottomFrames) && modeAssets.stageBottomFrames.length > 0
          ? modeAssets.stageBottomFrames
          : (modeAssets.stageBottom ? [modeAssets.stageBottom] : [])
        stageBottomFrames = frameIds.map(imageFor).filter(Boolean)
      }
      if(modeAssets.stageBottomExplicit && stageBottomFrames.length === 0) {
        skinData.stageBottomDisabled = true
      }
      skinData.stageBottomFrames = stageBottomFrames
      skinData.stageBottomImage = stageBottomFrames.length > 0 ? stageBottomFrames[0] : null
      let stageLightFrames = []
      if(!stageLightDisabled) {
        const frameIds = Array.isArray(modeAssets.stageLightFrames) && modeAssets.stageLightFrames.length > 0
          ? modeAssets.stageLightFrames
          : (modeAssets.stageLight ? [modeAssets.stageLight] : [])
        stageLightFrames = frameIds.map(imageFor).filter(Boolean)
      }
      if(modeAssets.stageLightExplicit && stageLightFrames.length === 0) {
        skinData.stageLightDisabled = true
      }
      skinData.stageLightFrames = stageLightFrames
      skinData.stageLightImage = stageLightFrames.length > 0 ? stageLightFrames[0] : null

      const hintDisabled = !!(modeAssets.stageHintDisabled || disabled.stageHint)
      const importedHint = hintDisabled ? null : imageFor(modeAssets.stageHint)
      skinData.hintDisabled = hintDisabled
      if(importedHint) {
        skinData.hintImage = importedHint
        skinData.hintAspect = true
      } else if(hintDisabled) {
        skinData.hintImage = null
        skinData.hintAspect = false
      } else if(modeAssets.stageHintExplicit) {
        skinData.hintImage = null
        skinData.hintAspect = false
      }

      const judgementLabels = ['300g', '300', '200', '100', '50', '0']
      const baseJudgements = Array.isArray(skinData.judgementImages) ? skinData.judgementImages.slice() : []
      const judgementImages = baseJudgements.slice(0, 6)
      while(judgementImages.length < 6) judgementImages.push(baseJudgements[0] || null)
      const modeJudgements = modeAssets.judgements || manifest.judgements || {}
      const modeJudgementDisabled = modeAssets.judgementDisabled || manifest.judgementDisabled || {}
      const disabledJudgements = disabled.judgements || {}
      for(let i = 0; i < judgementLabels.length; i++) {
        const label = judgementLabels[i]
        const isDisabled = !!(modeJudgementDisabled[label] || disabledJudgements[label] || (manifest.judgementDisabled && manifest.judgementDisabled[label]))
        const importedJudgement = isDisabled
          ? null
          : imageFor(modeJudgements[label] || (manifest.judgements && manifest.judgements[label]))
        if(importedJudgement) judgementImages[i] = importedJudgement
        else if(isDisabled) judgementImages[i] = null
      }
      skinData.judgementImages = judgementImages

      if(Array.isArray(runtime.comboGlyphs) && runtime.comboGlyphs.length === 10) {
        skinData.comboUseImages = true
        skinData.comboGlyphs = runtime.comboGlyphs
        skinData.comboCommonHeight = runtime.comboCommonHeight || 0
        skinData.comboOverlap = Number(manifest.combo && manifest.combo.overlap) || 0
      } else {
        skinData.comboUseImages = false
        skinData.comboGlyphs = null
        skinData.comboCommonHeight = 0
        skinData.comboOverlap = Number(manifest.combo && manifest.combo.overlap) || 0
      }

      if(this.importedBaseSkinId !== manifest.id) {
        this.importedBaseSkinId = manifest.id
        this.importedBaseControls = {
          columnSize: this.columnSize,
          hitPosition: this.hitPosition,
          comboPosition: this.comboPosition,
          comboSize: this.comboSize,
          judgementPosition: this.judgementPosition,
          judgementSize: this.judgementSize,
          judgementBounce: this.judgementBounce,
          effectSize: this.effectSize,
        }
      }

      skinData.config = modeConfig
      skinData.importedConfig = modeConfig
      skinData.modeAssets = modeAssets
      skinData.disabled = disabled
      skinData.imported = true
      skinData.importedSkinId = manifest.id
    },
    loadKeyMode() {
      this.keysDown = []
      this.lightStates = []
      for(let i = 0; i < this.keyMode; i++) {
        this.keysDown.push(false)
      }
    },
    shuffle(array) {
      for (let i = array.length - 1; i > 0; i--) {
        let j = Math.floor(Math.random() * (i + 1));
        [array[i], array[j]] = [array[j], array[i]];
      }
    },
  },
  destroyed () {
    this.skinLoadToken++
    releaseLoadedImportedSkin()
    removeEventListener('keydown', this.processKeyDown)
    removeEventListener('keyup', this.processKeyUp)
    if(this._onWindowResize) {
      window.removeEventListener('resize', this._onWindowResize)
      this._onWindowResize = null
    }
    if(this._resizeObserver) {
      this._resizeObserver.disconnect()
      this._resizeObserver = null
    }
    if(this._resizeFrame != null) {
      if(this._resizeFrameUsesRaf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(this._resizeFrame)
      else clearTimeout(this._resizeFrame)
      this._resizeFrame = null
    }

    clearInterval(this.gameLoopInterval)
    if(this.startSongTimeout != null) {
      clearTimeout(this.startSongTimeout)
      this.startSongTimeout = null
    }
    for(let hitSound of Object.values(this.hitSounds)) {
      if(hitSound != null) hitSound.unload()
    }
    //clearInterval(this.addNotesInterval)
  }
}
</script>

<style>
#gameCanvas {
    width: 100%;
    height: 100%;
    object-fit: contain;
}
#canvasWrapper {
  position: relative;
  width: 100%;
  height: 100%;
  background-color: black;
  display: flex;
  justify-content: center;
  align-items: center;
}
.skip-intro-btn {
  position: absolute;
  right: 24px;
  bottom: 24px;
  z-index: 2;
}
.skip-intro-btn--above-fps {
  bottom: 64px;
}
.skip-key-badge {
  padding: 2px 6px;
  border-radius: 3px;
  background: rgba(0, 0, 0, 0.28);
  font-size: 0.75rem;
  line-height: 1.2;
}
</style>