<script setup>
import { ref, onMounted } from 'vue'
import io from 'socket.io-client'
import { main } from '@/ktJS/orbitcontrols'
import { CACHE } from '@/ktJS/CACHE.js'

const sceneContainerRef = ref(null)
const sceneRef = ref(null)
const videoRef = ref(null)
// 连接到服务器
const socket = io()

let worker
let dataChannel
let userId, roomId
let peerConnection = new RTCPeerConnection({
  iceServers: [{ urls: 'stun:10.1.10.222:3478', username: 'ubuntu', credential: '123456' }],
  codecs: [{ kind: 'video', mimeType: 'video/h264', hardwareAcceleration: true }]
})

function setupWebRTC(cb) {
  const urls = window.location.href.split('/')
  roomId = urls[urls.length - 2]
  roomId = roomId.slice(0, roomId.length - 1)
  // 监听连接事件
  socket.on('connection', (id) => {
    // console.log('Connected to server', id)
    userId = id

    const data = {
      userId,
      roomId,
      type: 'join'
    }
    socket.emit('joinRoom', JSON.stringify(data))
  })

  // 监听从服务器收到的消息
  socket.on('message', (message) => {
    // console.log('Message from server:', JSON.parse(message))

    const data = JSON.parse(message)
    if (!data) return
  })

  // 断开连接
  socket.on('disconnect', () => {
    // console.log('Disconnected from server')
  })

  // 监听ICE候选者并广播
  peerConnection.onicecandidate = (event) => {
    if (event.candidate) {
      const data = {
        userId,
        roomId,
        candidate: event.candidate
      }

      socket.emit('ice-candidate', JSON.stringify(data))
    }
  }

  // 监听来自对端的answer
  socket.on('answer', (answer) => {
    peerConnection.setRemoteDescription(new RTCSessionDescription(answer))
  })

  // 创建一个数据通道
  dataChannel = peerConnection.createDataChannel(roomId)

  dataChannel.onopen = () => {
    console.log('Data channel is open and ready to transfer data.')

    // const orbitOpts = {
    //   position: CACHE.container.controls.object.position,
    //   target: CACHE.container.controls.target,
    //   near: CACHE.container.controls.object.near,
    //   far: CACHE.container.controls.object.far,
    //   fov: CACHE.container.controls.object.fov,
    //   minPolarAngle: CACHE.container.controls.minPolarAngle,
    //   maxPolarAngle: CACHE.container.controls.maxPolarAngle,
    //   minDistance: CACHE.container.controls.minDistance,
    //   maxDistance: CACHE.container.controls.maxDistance,
    //   autoRotate: CACHE.container.controls.autoRotate,
    //   autoRotateSpeed: CACHE.container.controls.autoRotateSpeed,
    //   enableDamping: CACHE.container.controls.enableDamping,
    //   dampingFactor: CACHE.container.controls.dampingFactor
    // }
    // const data = {
    //   type: 'cameraOpts',
    //   data: orbitOpts
    // }

    // dataChannel.send(JSON.stringify(data))
  }

  dataChannel.onmessage = (event) => {
    // 处理接收到的数据
    // console.log('Received:', event.data)

    if (!worker) return

    const data = JSON.parse(event.data)

    worker.postMessage({
      type: 'control',
      data
    })
  }
}

onMounted(() => {
  setupWebRTC()

  // web worker
  worker = main(sceneContainerRef.value)
  worker.onmessage = (e) => {
    if (e.data.type === 'loaded') {
      const stream = sceneContainerRef.value.captureStream(60)

      stream.getTracks().forEach((track) => {
        const sender = peerConnection.addTrack(track, stream)

        setTimeout(async () => {
          try {
            const params = sender.getParameters()
            console.log(params)
            params.encodings = [
              {
                scaleResolutionDownBy: 1,
                maxBitrate: 6000000,
                maxFramerate: 60,
                networkPriority: 'high'
              }
            ]
            await sender.setParameters(params)

            // 创建offer并设置本地描述
            peerConnection
              .createOffer({
                offerToReceiveVideo: true,
                codecPreferences: ['video/H264; profile-level-id=42e01f'], // 优先选择特定编解码器
                // 强制启用带宽反馈
                transportOptions: {
                  optional: [{ RtpTransport: 'transport-cc' }]
                }
              })
              .then((offer) => peerConnection.setLocalDescription(offer))
              .then(() => {
                // 发送offer到对端
                const data = {
                  userId,
                  roomId,
                  offer: peerConnection.localDescription
                }
                socket.emit('offer', JSON.stringify(data))
              })
          } catch (error) {
            console.error('设置编码参数失败:', error)
          }
        }, 0)

        setInterval(async () => {
          const stats = await peerConnection.getStats()
          stats.forEach((report) => {
            if (report.type === 'outbound-rtp') {
              console.log('当前码率:', report, report.frameWidth, report.frameHeight)
            }
          })
        }, 1000)
      })

      worker.postMessage({ type: 'initVideo' })
    } else if (e.data.type === 'updateVideo') {
      createImageBitmap(videoRef.value, { imageOrientation: 'flipY' }).then((bitmap) => {
        worker.postMessage({ type: 'updateVideoTexture', bitmap }, [bitmap])
        bitmap.close()
      })
    }
  }

  videoRef.value.addEventListener('loadedmetadata', function (e) {
    console.log(`Remote video videoWidth:  ${e.target.videoWidth}px,  videoHeight: ${e.target.videoHeight}px`)
    // videoRef.value.style.width = `1920px`
    // videoRef.value.style.height = `919px`
  })
})
</script>

<template>
  <div class="root">
    <div class="scene" ref="sceneRef">
      <canvas ref="sceneContainerRef" class="sceneContainer"></canvas>
    </div>

    <video ref="videoRef" src="/assets/video/1.mp4" muted autoplay loop></video>
  </div>
</template>

<style scoped>
.root {
  width: 100%;
  height: 100%;
  position: absolute;
}
.scene {
  width: 100%;
  height: 100%;
  position: absolute;
}
.sceneContainer {
  width: 100%;
  height: 100%;
  pointer-events: auto;
  z-index: 1;
  position: absolute;
}
video {
  position: absolute;
  width: 600px;
  height: 400px;
  z-index: 2;
}
</style>
