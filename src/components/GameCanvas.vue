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
        let maxTimingWindow = this.getTimingWindow(5)
        if(id != null) {
          this.keysDown[id] = true
          if(this.playing && !this.paused) {
            let note = this.getFirstActiveNote(this.notes[id])
            if(note == null || note.pressed) return
            let offset = now - this.playStartTime - note.startTime
            if(Math.abs(offset) <= maxTimingWindow) {
              if(note.objectName == 'note')
                this.notes[id].shift()
              this.lastHitTime = now
              this.lastJudgement = this.getJudgement(offset)
              if(this.lastJudgement == 5) {
                if(note.objectName == 'longnote')
                  note.missed = true
                this.breakCombo()
                this.lastOffsets.push({ offset: -this.getTimingWindow(4), startTime: now })
              } else {
                if(note.objectName == 'longnote')
                  note.pressed = true
                if(note.hitSound != null && this.hitSounds[note.hitSound] != null) {
                  this.hitSounds[note.hitSound].play()
                }
                this.processKeyTap(id, offset, this.lastJudgement)
              }
            } 
          }
        }
      }
    },
    processKeyUp(event) {
      let id = this.hasKey(event.code)
      let now = this.getNow()
      let earlyTimingWindow = this.getTimingWindow(5)
      if (id != null) {
        this.keysDown[id] = false
        if(this.playing && !this.paused) {
          let note = this.getFirstActiveNote(this.notes[id])
          if(note != null && note.objectName == 'longnote') {
            let offset = now - this.playStartTime - note.endTime
            if(note.pressed && offset < -earlyTimingWindow) {  // Released longnote too soon
              note.missed = true
              note.pressed = false
              this.lastHitTime = now
              this.lastJudgement = 5
              this.breakCombo()
              this.lastOffsets.push({ offset: -this.getTimingWindow(4), startTime: now })
            }
            else if(note.pressed && Math.abs(offset) < earlyTimingWindow) { // Released in time
              this.notes[id].shift()
              this.lastHitTime = now
              this.lastJudgement = this.getJudgement(offset)
              if(this.lastJudgement == 5) {
                this.breakCombo()
                this.lastOffsets.push({ offset: -this.getTimingWindow(4), startTime: now })
              } else {
                this.processKeyTap(id, offset, this.lastJudgement)
              }
            }
          }
        }
      }
    },
    processKeyTap(column, offset, judgement) {
      let now = this.getNow()
      let maxOffset = this.getTimingWindow(4)
      this.combo += 1
      this.lastOffsets.push({ offset: offset < 0 ? Math.max(offset, -maxOffset) : Math.min(offset, maxOffset), startTime: now})
      this.onGoingEffects.push({ id: column, startTime: now })
      this.judgements[judgement] += 1
      this.accuracy += this.getAccuracy(judgement)
      this.totalAccuracy += this.getAccuracy(0)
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
      this.canvas.width = window.screen.width
      this.canvas.height = window.screen.height

      this.helperCanvas = document.createElement("canvas")
      this.helperContext = this.helperCanvas.getContext('2d')
      this.helperCanvas.width = this.canvas.width
      this.helperCanvas.height = this.canvas.height
      
      //this.addNotes()
      //this.addNotesInterval = setInterval(() => this.addNotes(), 1000.0)
      this.gameLoopInterval = setInterval(this.updateCanvas, 1000.0 / this.fps)
    },
    updateCanvas() {
      let now = this.getNow()
      if(this.playing && !this.paused) {
        this.checkTimeSounds()
        this.syncAudioClock()
        this.checkMisses()
      }
      this.clear()
      if(this.showBackground)
        this.drawBackground()
      this.drawStage()
      if(this.upScroll) {
        this.context.save()
        this.context.translate(this.canvas.width / 2, this.canvas.height / 2);
        this.context.scale(1, -1)
        this.context.translate(-this.canvas.width / 2, -this.canvas.height / 2);
      }
      if(this.showHint)
        this.drawHint()
      if(this.showLighting)
        this.drawLighting()
      if(this.playing)
        this.drawNotes()
      if(this.showLaneCoverTop)
        this.drawLaneCoverTop()
      if(this.showLaneCoverBottom)
        this.drawLaneCoverBottom()
      if(this.showReceptors)
        this.drawReceptors()
      if(this.showEffects)
        this.drawEffects()
      if(this.upScroll)
        this.context.restore()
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
        if(timeSound.start || elapsedMs < (timeSound.startTime + this.audioOffset) / this.songRate) continue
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
      if(Math.abs(driftMs) > 15) {
        this.playStartTime += driftMs
      } else if(Math.abs(driftMs) > 1) {
        this.playStartTime += driftMs * 0.25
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
      let widthStart = this.canvas.width / 2 - this.canvas.width * this.columnSize * this.keyMode / 2
      let widthLength = this.canvas.width * this.columnSize * this.keyMode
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
      let widthStart = this.canvas.width / 2 - this.canvas.width * this.columnSize * this.keyMode / 2
      let widthLength = this.canvas.width * this.columnSize * this.keyMode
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
      this.context.drawImage(this.backgroundImage ? this.backgroundImage : this.webmaniaBackgroundImage,
        0,
        0,
        this.canvas.width,
        this.canvas.height)
      this.context.globalAlpha = 1.0;

      this.context.fillStyle = 'black'
      this.context.beginPath();
      this.context.rect(this.canvas.width / 2 - this.columnSize * this.keyMode * this.canvas.width / 2, 0, this.columnSize * this.keyMode * this.canvas.width, this.canvas.height);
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
      this.context.fillText('OD' + this.timingWindows.toFixed(0) + ', ' + (this.songRate * this.difficulty.beatmap.bpm).toFixed(0) + 'bpm, ' + this.songRate.toFixed(2) + 'x', margin, this.canvas.height - margin)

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
    drawStage() {
      if(!this.skinData || !this.skinData.imported) return
      let laneWidth = this.canvas.width * this.columnSize
      let playfieldWidth = laneWidth * this.keyMode
      let playfieldLeft = (this.canvas.width - playfieldWidth) / 2
      let playfieldRight = playfieldLeft + playfieldWidth

      let leftImage = this.skinData.stageLeftImage
      if(leftImage && leftImage.width > 0 && leftImage.height > 0 && playfieldLeft > 0) {
        let height = this.canvas.height
        let width = height * leftImage.width / leftImage.height
        if(width > playfieldLeft) {
          width = playfieldLeft
          height = width * leftImage.height / leftImage.width
        }
        this.context.drawImage(leftImage, playfieldLeft - width, this.canvas.height - height, width, height)
      }

      let rightImage = this.skinData.stageRightImage
      if(rightImage && rightImage.width > 0 && rightImage.height > 0 && this.canvas.width - playfieldRight > 0) {
        let sideSpace = this.canvas.width - playfieldRight
        let height = this.canvas.height
        let width = height * rightImage.width / rightImage.height
        if(width > sideSpace) {
          width = sideSpace
          height = width * rightImage.height / rightImage.width
        }
        this.context.drawImage(rightImage, playfieldRight, this.canvas.height - height, width, height)
      }

      let bottomImage = this.skinData.stageBottomImage
      if(bottomImage && bottomImage.width > 0 && bottomImage.height > 0) {
        let width = playfieldWidth * 0.625
        let height = width * bottomImage.height / bottomImage.width
        let maxHeight = this.canvas.height * 0.75
        if(height > maxHeight) {
          height = maxHeight
          width = height * bottomImage.width / bottomImage.height
        }
        this.context.drawImage(bottomImage, this.canvas.width / 2 - width / 2, this.canvas.height - height, width, height)
      }
    },
    drawHint() {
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
      let now = this.getNow()
      let laneWidth = this.columnSize * this.canvas.width
      let playfieldLeft = (this.canvas.width - (laneWidth * this.keyMode)) / 2
      let hitLineY = this.canvas.height - (this.hitPosition * this.canvas.height)
      for(let i = 0; i < this.keyBindings[this.keyMode].length ; i++) {
        if (!this.keysDown[i]) continue
        if(this.skinData.imported) {
          let stageLightImage = this.skinData.stageLightImage
          if(stageLightImage && stageLightImage.width > 0 && stageLightImage.height > 0) {
            let stageWidth = laneWidth
            let stageHeight = stageWidth * stageLightImage.height / stageLightImage.width
            let maxHeight = this.canvas.height * 1.25
            if(stageHeight > maxHeight) {
              stageHeight = maxHeight
              stageWidth = stageHeight * stageLightImage.width / stageLightImage.height
            }
            let centerX = playfieldLeft + laneWidth * i + laneWidth / 2
            this.context.drawImage(stageLightImage, centerX - stageWidth / 2, hitLineY - stageHeight / 2, stageWidth, stageHeight)
          }
          let activeNote = this.notes && this.notes[i] ? this.getFirstActiveNote(this.notes[i]) : null
          let isLong = activeNote != null && activeNote.objectName == 'longnote' && activeNote.pressed
          let lightingSpec = isLong ? this.skinData.lightingL : this.skinData.lightingN
          if(lightingSpec && lightingSpec.disabled) continue
          let lightingImage = null
          let lightingWidth = laneWidth
          if(lightingSpec && lightingSpec.frames && lightingSpec.frames.length > 0) {
            let fps = lightingSpec.fps > 0 ? lightingSpec.fps : 48
            let frameIndex = Math.floor((now / 1000) * fps) % lightingSpec.frames.length
            lightingImage = lightingSpec.frames[frameIndex]
            let requestedWidth = lightingSpec.widths ? lightingSpec.widths[i] : null
            if(requestedWidth > 0) {
              let columnWidth = lightingSpec.columnWidths ? lightingSpec.columnWidths[i] : null
              if(columnWidth > 0) {
                let ratio = requestedWidth / columnWidth
                lightingWidth = laneWidth * Math.max(0.05, Math.min(4, ratio))
              }
            }
          } else if(this.skinData.lightingImages) {
            lightingImage = this.skinData.lightingImages[i]
          }
          if(!lightingImage || !lightingImage.width || !lightingImage.height) continue
          let lightingHeight = lightingWidth * lightingImage.height / lightingImage.width
          let lightingX = playfieldLeft + laneWidth * i + (laneWidth - lightingWidth) / 2
          this.context.drawImage(
            lightingImage,
            lightingX,
            hitLineY - (lightingHeight / 2),
            lightingWidth,
            lightingHeight)
        } else {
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
      this.context.fillText(this.combo.toFixed(0), this.canvas.width / 2, this.canvas.height - this.canvas.height * this.comboPosition)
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
        let width = glyph.crop.w * scale
        let height = glyph.crop.h * scale
        layout.push({ glyph, width, height })
        totalWidth += width
      }
      totalWidth -= overlap * (layout.length - 1)
      let centerX = this.canvas.width / 2
      let centerY = this.canvas.height - (this.comboPosition * this.canvas.height)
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
      let difference = this.getNow() - this.lastHitTime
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
      for(let i = 0; i < this.keyBindings[this.keyMode].length ; i++) {
        let receptorImage = this.skinData.noteColored ? this.skinData.receptorImage : this.skinData.receptorImages[i]
        let receptorDownImage = this.skinData.noteColored ? this.skinData.receptorDownImage : this.skinData.receptorDownImages[i]
        let receptorWidth = this.columnSize * this.canvas.width
        let receptorHeight =  receptorWidth * receptorImage.height / receptorImage.width
        let receptorStartX = ((this.canvas.width - (receptorWidth * this.keyMode)) / 2) + (receptorWidth * i)
        let receptorStartY = this.canvas.height - (this.hitPosition * this.canvas.height) - (receptorHeight / 2)

        this.context.save()
        this.context.translate(receptorStartX + receptorWidth / 2, receptorStartY + receptorHeight / 2);
        if(this.upScroll)
          this.context.scale(1, -1)
        if(this.skinData.rotate)
          this.context.rotate(this.skinData.rotate[this.keyMode][i])
        this.context.translate(-receptorStartX - receptorWidth / 2, -receptorStartY - receptorHeight / 2);

        if (this.keysDown[i]) {
          this.context.drawImage(
            receptorDownImage,
            receptorStartX,
            receptorStartY,
            receptorWidth,
            receptorHeight
          )
        } else {
          this.context.drawImage(
            receptorImage,
            receptorStartX,
            receptorStartY,
            receptorWidth,
            receptorHeight
          )
        }

        this.context.restore()
      }
    },
    drawNotes() {
      let now = this.getNow()
      let playableHeight = this.canvas.height - (this.hitPosition * this.canvas.height)
      let screenTime = this.scrollSpeed //miliseconds that will appear on screen
      let noteWidth = this.columnSize * this.canvas.width
      for(let column = 0; column < this.notes.length; column++) {
        for(let i = 0; i < this.notes[column].length; i++) {
          let note = this.notes[column].peekAt(i)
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
                note.pressed && difference < 0 ? pressedBodyHeight : bodyHeight,
              )
              this.helperContext.drawImage( // longnote cap
                lnCapImage,
                ((this.canvas.width - (noteWidth * this.keyMode)) / 2) + (noteWidth * column),
                playableHeight - (capDifference * playableHeight / screenTime) - capHeight / 2,
                noteWidth,
                capHeight,
              )

              let noteStartX = ((this.canvas.width - (noteWidth * this.keyMode)) / 2) + (noteWidth * column)
              let noteStartY = note.pressed && difference < 0 ? playableHeight - (noteHeight / 2) : playableHeight - (difference * playableHeight / screenTime) - (noteHeight / 2)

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
      for(let i = 0; i < queue.length; i++) {
        let note = queue.peekAt(i)
        if(!note.missed) {
          return note
        }
      }
      return null
    },
    checkMisses() {
      let now = this.getNow()
      let lateTimingWindow = this.getTimingWindow(4)
      for(let queue of this.notes) {
        let processed = false
        while(processed != true) {
          let note = this.getFirstActiveNote(queue)
          note != null && ((note.objectName == 'longnote' && now - this.playStartTime - note.endTime >= lateTimingWindow) || now - this.playStartTime - note.startTime >= lateTimingWindow) && note.missed != true
          if(note == null) { // Empty
            processed = true
          } else if(note.objectName == 'longnote') { // Missed Longnote
            if(now - this.playStartTime - note.startTime >= lateTimingWindow && !note.pressed) { // Missed start
              note.missed = true
              this.lastHitTime = now
              this.lastJudgement = 5
              this.breakCombo()
            } else if(note.pressed && now - this.playStartTime - note.endTime >= lateTimingWindow) { // Missed end
              queue.shift()
              this.lastHitTime = now
              this.lastJudgement = 5
              this.breakCombo()
            } else {
              processed = true
            }
          } else { // Missed Normal note
            if(now - this.playStartTime - note.startTime >= lateTimingWindow) {
              queue.shift()
              this.lastHitTime = now
              this.lastJudgement = 5
              this.breakCombo()
            } else {
              processed = true
            }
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
      switch(judgement) {
        case 0:
          return 17
        case 1:
          return 65 - this.timingWindows * 3
        case 2:
          return 98 - this.timingWindows * 3
        case 3:
          return 128 - this.timingWindows * 3
        case 4:
          return 152 - this.timingWindows * 3
        case 5:
          return 189 - this.timingWindows * 3
      }
      return 0
    },
    getJudgement(timing) {
      if(timing <= -this.getTimingWindow(4))
        return 5
      let absTiming = Math.abs(timing)
      for(let i = 0; i < 6; i++) {
        if(absTiming <= this.getTimingWindow(i)) {
          return i
        }
      }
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
      this.timingWindows = event.detail.timingWindows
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
          let howl = new Howl({
            src: [hitSound[1]],
            rate: this.songRate,
            format: format != null ? [format] : undefined,
          })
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

        let mainAudioName = event.detail.beatmap.audioFilename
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
    startSong() {
      if(this.startSongTimeout != null) {
        clearTimeout(this.startSongTimeout)
        this.startSongTimeout = null
      }
      if(this.playing) return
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
      const mode = manifest.modes && manifest.modes[this.keyMode]
      const modeAssets = mode && mode.assets ? mode.assets : {}
      const modeConfig = mode && mode.config ? mode.config : {}
      const skinData = this.skinData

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
        const baseNote = fallbackAt(baseNoteImages, i)
        const baseBody = fallbackAt(baseLnBodies, i)
        const baseCap = fallbackAt(baseLnCaps, i)
        const baseReceptor = fallbackAt(baseReceptors, i)
        const baseReceptorDown = fallbackAt(baseReceptorDowns, i)

        const note = importedNote || baseNote
        const head = importedHead || importedNote || baseNote
        const tail = importedTail || importedHead || importedNote || baseCap || baseNote
        const body = importedBody || baseBody || note
        const receptor = importedReceptor || baseReceptor
        const receptorDown = importedReceptorDown || baseReceptorDown || receptor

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

      const buildLighting = (type) => {
        const spec = modeAssets[type] || {}
        const frames = Array.isArray(spec.frames)
          ? spec.frames.map(imageFor).filter(Boolean)
          : []
        const fps = Number(modeConfig.lightFramePerSecond)
        return {
          frames,
          disabled: !!spec.disabled,
          widths: Array.isArray(spec.widths) ? spec.widths : [],
          columnWidths: Array.isArray(modeConfig.columnWidths) ? modeConfig.columnWidths : [],
          fps: Number.isFinite(fps) && fps > 0 ? fps : 48,
        }
      }
      skinData.lightingN = buildLighting('lightingN')
      skinData.lightingL = buildLighting('lightingL')

      skinData.stageLeftImage = imageFor(modeAssets.stageLeft)
      skinData.stageRightImage = imageFor(modeAssets.stageRight)
      skinData.stageBottomImage = imageFor(modeAssets.stageBottom)
      skinData.stageLightImage = imageFor(modeAssets.stageLight)
      const importedHint = imageFor(modeAssets.stageHint)
      if(importedHint) {
        skinData.hintImage = importedHint
        skinData.hintAspect = true
      }

      const judgementLabels = ['300g', '300', '200', '100', '50', '0']
      const baseJudgements = Array.isArray(skinData.judgementImages) ? skinData.judgementImages.slice() : []
      const judgementImages = baseJudgements.slice(0, 6)
      while(judgementImages.length < 6) judgementImages.push(baseJudgements[0])
      for(let i = 0; i < judgementLabels.length; i++) {
        const label = judgementLabels[i]
        const importedJudgement = imageFor(manifest.judgements && manifest.judgements[label])
        if(importedJudgement) judgementImages[i] = importedJudgement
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
        skinData.comboOverlap = 0
      }

      skinData.imported = true
      skinData.importedSkinId = manifest.id
    },
    loadKeyMode() {
      this.keysDown = []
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