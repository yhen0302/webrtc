<script setup>
import { ref, onMounted } from 'vue'
import { loadSceneByJSON, sceneOnLoad } from '@/ktJS'
import io from 'socket.io-client'

const sceneContainerRef = ref(null)
const css2dRendererRef = ref(null)
const css3dRendererRef = ref(null)
let renderer, css2dRenderer, css3dRenderer, cssScene, cssCamera, cssControls
const videoRef = ref(null)

let dataChannel
let roomId, userId
let peerConnection = new RTCPeerConnection({
  iceServers: [{ urls: 'stun:10.1.10.222:3478', username: 'ubuntu', credential: '123456' }],
  codecs: [{ kind: 'video', mimeType: 'video/h264', hardwareAcceleration: true }]
})

const doubleClickDelay = 200 // 双击的时间阈值（毫秒）
let isDrag = false
let clickTimer = null
let clickCount = 0
let moveDistance = 0

function regsiterEvents() {
  const handleMousemove = ($event) => {
    moveDistance += Math.pow($event.movementX, 2) + Math.pow($event.movementY, 2)

    const data = {
      button: $event.button,
      clientX: $event.clientX,
      clientY: $event.clientY,
      type: isDrag ? 'dragmove' : 'mousemove'
    }

    dataChannel.send(JSON.stringify(data))
  }

  window.addEventListener('mousemove', handleMousemove)

  window.onmousedown = ($event) => {
    // console.log('onmousedown' , $event)
    clickCount++
    moveDistance = 0
    isDrag = true

    const data = {
      button: $event.button,
      clientX: $event.clientX,
      clientY: $event.clientY,
      type: 'mousedown'
    }

    dataChannel.send(JSON.stringify(data))
  }

  window.onmouseup = ($event) => {
    isDrag = false
    if (clickTimer) clearTimeout(clickTimer)
    clickTimer = setTimeout(() => {
      let type = 'mouseup'
      if (clickCount >= 2) type = 'dblclick'
      const data = {
        button: $event.button,
        clientX: $event.clientX,
        clientY: $event.clientY,
        moveDistance,
        type
      }
      dataChannel.send(JSON.stringify(data))
      clickCount = 0
    }, doubleClickDelay)
  }

  window.onwheel = ($event) => {
    const data = {
      button: $event.button,
      clientX: $event.clientX,
      clientY: $event.clientY,
      deltaY: $event.deltaY,
      type: 'wheel'
    }

    dataChannel.send(JSON.stringify(data))
  }
}

function loadCssRenderers() {
  // renders
  renderer = new Bol3D.WebGLRenderer({ canvas: sceneContainerRef.value, alpha: true, precision: 'highp', logarithmicDepthBuffer: true })
  renderer.setPixelRatio(window.devicePixelRatio)
  renderer.setSize(window.innerWidth, window.innerHeight)

  css2dRenderer = new Bol3D.CSS2DRenderer(css2dRendererRef.value)
  css3dRenderer = new Bol3D.CSS3DRenderer(css3dRendererRef.value)
  css2dRenderer.setSize(window.innerWidth, window.innerHeight)
  css3dRenderer.setSize(window.innerWidth, window.innerHeight)

  // cssScene, cssCamera
  cssScene = new Bol3D.Scene()
  let cameraOpts = {
    near: 0.001,
    far: 1000000,
    fov: 60,
    position: { x: -100.93834996772046, y: 97.63626032017947, z: -162.615639425922 },
    target: { x: 4.499562296257238, y: 32.715166396237635, z: -55.2177601157735 },
    maxPolarAngle: Math.PI * 0.5,
    minDistance: 0,
    maxDistance: 100000,
    autoRotate: false,
    autoRotateSpeed: 1,
    minPolarAngle: 0,
    enableDamping: true,
    dampingFactor: 0.05
  }
  cssCamera = new Bol3D.PerspectiveCamera(cameraOpts.fov, window.innerWidth / window.innerHeight, cameraOpts.near, cameraOpts.far)
  cssCamera.position.set(cameraOpts.position.x, cameraOpts.position.y, cameraOpts.position.z)
  cssCamera.lookAt(cameraOpts.target.x, cameraOpts.target.y, cameraOpts.target.z)
  cssCamera.updateProjectionMatrix()

  // cssContorls
  cssControls = new Bol3D.OrbitControls(cssCamera, renderer.domElement)
  cssControls.minPolarAngle = cameraOpts.minPolarAngle
  cssControls.maxPolarAngle = cameraOpts.maxPolarAngle
  cssControls.minDistance = cameraOpts.minDistance
  cssControls.maxDistance = cameraOpts.maxDistance
  cssControls.object.position.set(cameraOpts.position.x, cameraOpts.position.y, cameraOpts.position.z)
  cssControls.target.set(cameraOpts.target.x, cameraOpts.target.y, cameraOpts.target.z)
  cssControls.autoRotate = cameraOpts.autoRotate
  cssControls.autoRotateSpeed = cameraOpts.autoRotateSpeed
  cssControls.enableDamping = cameraOpts.enableDamping
  cssControls.dampingFactor = cameraOpts.dampingFactor

  // const popup2DObject = new Bol3D.POI.InfoBox2DObject({
  //   infoBox: {
  //     data: [
  //       {
  //         title: '  标题：',
  //         content: 'infoBox2DObject',
  //         id: 0
  //       },
  //       {
  //         title: '标题2：',
  //         content: 'infoBox2DObject',
  //         id: 1
  //       },
  //       {
  //         title: '标题3：',
  //         content: 'infoBox2DObject',
  //         id: 2
  //       },
  //       {
  //         title: '标题4：',
  //         content: 'infoBox2DObject',
  //         id: 3
  //       }
  //     ],
  //     style: {
  //       margin: '10px 0 0 40px'
  //     }
  //   },
  //   bgColor: '#cccccc',
  //   bgOpacity: 1
  // })
  // cssScene.add(popup2DObject)

  // const popup3DObject = new Bol3D.POI.InfoBox3DObject({
  //   infoBox: {
  //     data: [
  //       {
  //         title: '  标题：',
  //         content: 'popup3DObject',
  //         id: 0
  //       },
  //       {
  //         title: '标题2：',
  //         content: 'popup3DObject',
  //         id: 1
  //       },
  //       {
  //         title: '标题3：',
  //         content: 'popup3DObject',
  //         id: 2
  //       },
  //       {
  //         title: '标题4：',
  //         content: 'popup3DObject',
  //         id: 3
  //       }
  //     ],
  //     style: {
  //       margin: '10px 0 0 10px'
  //     }
  //   },
  //   bgColor: '#cccccc',
  //   bgOpacity: 1
  // })
  // cssScene.add(popup3DObject)

  // resize events
  const onWindowResize = () => {
    css2dRenderer.setSize(window.innerWidth, window.innerHeight)
    css3dRenderer.setSize(window.innerWidth, window.innerHeight)
    renderer.setSize(window.innerWidth, window.innerHeight)
  }

  window.addEventListener('resize', onWindowResize, false)

  // render animation
  const animation = () => {
    requestAnimationFrame(animation)

    cssControls.update()
    renderer.render(cssScene, cssCamera)
    css2dRenderer.render(cssScene, cssCamera)
    css3dRenderer.render(cssScene, cssCamera)
  }
  renderer.setAnimationLoop(animation)
}

function setupWebRTC() {
  peerConnection.ondatachannel = (event) => {
    dataChannel = event.channel

    dataChannel.onopen = () => {
      // loadCssRenderers()
      regsiterEvents()
      // console.log('Data channel is open and ready to transfer data.')
    }

    dataChannel.onmessage = (event) => {
      const data = JSON.parse(event.data)
      console.log('Message from server:', data)

      if (data.type === 'cameraOpts') {
        const orbitOpts = data.data
        // controls update
        cssCamera.position.set(orbitOpts.position.x, orbitOpts.position.y, orbitOpts.position.z)
        cssCamera.near = orbitOpts.near
        cssCamera.far = orbitOpts.far
        cssCamera.fov = orbitOpts.fov
        cssControls.minPolarAngle = orbitOpts.minPolarAngle
        cssControls.maxPolarAngle = orbitOpts.maxPolarAngle
        cssControls.minDistance = orbitOpts.minDistance
        cssControls.maxDistance = orbitOpts.maxDistance
        cssControls.target.set(orbitOpts.target.x, orbitOpts.target.y, orbitOpts.target.z)
        cssControls.autoRotate = orbitOpts.autoRotate
        cssControls.autoRotateSpeed = orbitOpts.autoRotateSpeed
        cssControls.enableDamping = orbitOpts.enableDamping
        cssControls.dampingFactor = orbitOpts.dampingFactor

        cssControls.object.updateProjectionMatrix()
        cssControls.update()
      }
    }
  }
  // 当有视频轨道可用时，将其设置为视频元素的源
  peerConnection.ontrack = (event) => {
    console.log('ontrack', event)
    const remoteStream = event.streams[0]
    // videoRef.value.srcObject = remoteStream

    // 方式2：通过 getStats() 检测
    let t = setInterval(() => {
      peerConnection.getStats().then((stats) => {
        stats.forEach((report) => {
          if (report.type === 'inbound-rtp' && report.kind === 'video') {
            console.log('Frame width (via getStats):', report.frameWidth, report)
            if (report.frameWidth >= 0) {
              videoRef.value.srcObject = remoteStream
              clearInterval(t)
              t = null
            }
          }
        })
      })
    }, 1000)

    
  }

  videoRef.value.addEventListener('loadedmetadata', function (e) {
    console.log(`Remote video videoWidth:  ${e.target.videoWidth}px,  videoHeight: ${e.target.videoHeight}px`)
    // videoRef.value.style.width = `1920px`
    // videoRef.value.style.height = `919px`
  })
}

onMounted(() => {
  // create webrtc stream
  setupWebRTC()

  // 连接到服务器
  const socket = io()

  // 监听连接事件
  socket.on('connection', (id) => {
    // console.log('Connected to server', id)
    userId = id
    // 房间ID unique
    roomId = `room-${id}`

    const data = {
      userId,
      roomId,
      type: 'create'
    }
    socket.emit('joinRoom', JSON.stringify(data))
  })

  // 监听从服务器收到的消息
  socket.on('message', (message) => {
    // console.log('Message from server:', JSON.parse(message))

    const data = JSON.parse(message)
    if (!data) return

    if (data.type === 'createStream') {
      socket.emit('createStream', data.roomId)
    }
  })

  // 断开连接
  socket.on('disconnect', () => {
    // console.log('Disconnected from server')
  })

  // 处理来自客户端A的offer
  socket.on('offer', (offer) => {
    peerConnection
      .setRemoteDescription(new RTCSessionDescription(offer))
      .then(() => peerConnection.createAnswer())
      .then((answer) => {
        peerConnection.setLocalDescription(answer)

        const data = {
          roomId,
          userId,
          answer
        }
        socket.emit('answer', JSON.stringify(data))
      })
      .catch((error) => console.error('Setting remote description failed:', error))
  })

  // 处理来自客户端A的candidate
  socket.on('ice-candidate', (candidate) => {
    peerConnection.addIceCandidate(new RTCIceCandidate(candidate)).catch((error) => console.error('Adding ICE candidate failed:', error))
  })
})
</script>

<template>
  <div class="scene">
    <video class="video1" ref="videoRef" autoplay muted @contextmenu.prevent></video>
    <canvas ref="sceneContainerRef" class="sceneContainer" @contextmenu.prevent></canvas>
    <div class="css2dRenderer cssRenderer" ref="css2dRendererRef"></div>
    <div class="css3dRenderer cssRenderer" ref="css3dRendererRef"></div>
  </div>
</template>

<style scoped>
.scene {
  width: 100%;
  height: 100%;
  position: relative;
}
.video1 {
  width: 100%;
  height: 100%;
  pointer-events: auto;
  z-index: 1;
  position: absolute;
  object-fit: cover;
}
.cssRenderer {
  position: absolute;
  pointer-events: none;
  left: 0;
  top: 0;
  z-index: 2;
}
.css2dRenderer {
}
.css3dRenderer {
}
.sceneContainer {
  width: 100%;
  height: 100%;
  z-index: 1;
  position: absolute;
  left: 0;
  top: 0;
  pointer-events: auto;
}
</style>
