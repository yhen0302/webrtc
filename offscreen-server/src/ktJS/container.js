import * as Bol3D from './main.js'
import { PickHelper } from './picker'
import { STATE } from './STATE'
import { cameraAnimation, cloneMaterial, degToRad, flattenNodes, loadSkyMaterial, traverseGenerateUUID, traverseUpdateModelByNode2 } from './util'
import { darkLamberMaterial, darkLamberMaterialT, darkLineMaterial, darkLineMaterialT, darkMaterial, darkMaterialT, darkPhongMaterial, darkPhongMaterialT, darkPointsMaterial, darkPointsMaterialT, darkShaderMaterial, darkShaderMaterialT, darkSpriteMateral, darkSpriteMateralT, darkStandardMaterial, darkStandardMaterialT } from './bloomMaterials.js'

const sceneOpts = {
    antialias: true,
    alpha: false,
    logarithmicDepthBuffer: true,
    precision: 'highp',
    bgColor: '#000000',
    sortObjects: true,
    devicePixelRatio: 1,
    enableShadow: false,
    toneMappingType: Bol3D.LinearToneMapping,
    toneMappingExposure: 1,
}

export class Container {
    constructor(inputElement, domElement, opts) {
        this.inputElement = inputElement
        this.domElement = domElement
        this.assetsPath = opts.assetsPath
        this.publicPath = opts.publicPath
        this.sceneAnimations = {}
        this.sceneModels = []
        this.pageUUID = -1
        this.tweenGroup = new Bol3D.TWEEN.Group()

        this.pointLights = []
        this.directionLights = []
        this.spotLights = []

        this.materialImages = {}

        this.clickObjects = []

        this.init()
    }

    init() {
        // renderer
        Bol3D.ColorManagement.enabled = true
        Bol3D.ColorManagement.workingColorSpace = Bol3D.LinearSRGBColorSpace
        this.renderer = new Bol3D.WebGLRenderer({ antialias: sceneOpts.antialias, canvas: this.domElement, precision: sceneOpts.precision, logarithmicDepthBuffer: sceneOpts.logarithmicDepthBuffer, alpha: sceneOpts.alpha })
        this.renderer.setClearColor(sceneOpts.bgColor, sceneOpts.alpha ? 0 : 1)
        this.renderer.autoClear = false
        this.renderer.sortObjects = sceneOpts.sortObjects
        this.renderer.outputColorSpace = Bol3D.SRGBColorSpace
        this.renderer.setPixelRatio(sceneOpts.devicePixelRatio)
        this.renderer.setSize(this.inputElement.clientWidth, this.inputElement.clientHeight, false)
        this.renderer.shadowMap.enabled = sceneOpts.enableShadow
        this.renderer.shadowMap.type = Bol3D.PCFSoftShadowMap
        this.renderer.toneMapping = sceneOpts.toneMappingType
        this.renderer.toneMappingExposure = sceneOpts.toneMappingExposure // 曝光系数
        // scene
        this.scene = new Bol3D.Scene()
        // camera & controls
        const fov = 70;
        const aspect = 2; // the canvas default
        const near = 0.001;
        const far = 1000000;
        this.camera = new Bol3D.PerspectiveCamera(fov, aspect, near, far);
        this.camera.position.z = 400;
        this.controls = new Bol3D.OrbitControls(this.camera, this.inputElement);
        this.controls.target.set(0, 0, 0);
        this.controls.update();
        // passes start
        // render pass
        const parameters = {
            magFilter: Bol3D.LinearFilter,
            minFilter: Bol3D.LinearFilter,
            samples: 0,
            // anisotropy: 16,
            colorSpace: Bol3D.SRGBColorSpace
        }
        this.renderPass = new Bol3D.RenderPass(this.scene, this.camera)
        this.msaaTarget = new Bol3D.WebGLRenderTarget(this.inputElement.clientWidth, this.inputElement.clientHeight, parameters)
        this.sceneComposer = new Bol3D.EffectComposer(this.renderer, this.msaaTarget)
        this.sceneComposer.addPass(this.renderPass)
        this.bloomComposer = new Bol3D.EffectComposer(this.renderer, this.msaaTarget)
        this.bloomComposer.renderToScreen = false
        this.bloomComposer.addPass(this.renderPass)

        // filter pass
        this.filterPass = new Bol3D.FilterPass({
            hue: 0,
            saturation: 1,
            vibrance: 0,
            brightness: 0,
            contrast: 1
        })
        this.filterPass.enabled = false
        this.sceneComposer.addPass(this.filterPass)

        // FXAA
        this.fxaaPass = new Bol3D.ShaderPass(Bol3D.FXAAShader)
        this.fxaaPass.material.uniforms['resolution'].value.x = 1 / (this.inputElement.clientWidth)
        this.fxaaPass.material.uniforms['resolution'].value.y = 1 / (this.inputElement.clientHeight)
        this.sceneComposer.addPass(this.fxaaPass)

        // bloom pass
        this.bloomPass = new Bol3D.UnrealBloomPass(new Bol3D.Vector2(this.inputElement.clientWidth, this.inputElement.clientHeight), 1.5, 0, 0.85)
        this.bloomPass.enabled = false
        this.bloomComposer.addPass(this.bloomPass)

        // bloom final pass
        this.finalbloomPass = new Bol3D.ShaderPass(
            new Bol3D.ShaderMaterial({
                uniforms: {
                    baseTexture: { value: null },
                    bloomTexture: { value: this.bloomComposer.renderTarget2.texture }
                },
                vertexShader: Bol3D.bloomVertexShader,
                fragmentShader: Bol3D.bloomFragShader
            }),
            'baseTexture'
        )
        this.finalbloomPass.needsSwap = true
        this.sceneComposer.addPass(this.finalbloomPass)

        // dof pass
        this.bokehPass = new Bol3D.BokehPass(this.scene, this.camera, {
            focus: 100.0,
            aperture: 0.00001,
            maxblur: 0.01,
            width: this.inputElement.clientWidth,
            height: this.inputElement.clientHeight
        })
        this.sceneComposer.addPass(this.bokehPass)
        this.bokehPass.enabled = false

        // outline pass
        const outlineParams = {
            edgeStrength: 3,
            edgeGlow: 0,
            edgeThickness: 1,
            pulsePeriod: 0,
            visibleEdgeColor: '#98e10f',
            hiddenEdgeColor: '#190a05',
            msaa: false,
            downSampleRatio: 2
        }
        this.outlineObjects = []
        this.outlinePass = new Bol3D.OutlinePass(new Bol3D.Vector2(this.inputElement.clientWidth, this.inputElement.clientHeight), this.scene, this.camera, this.outlineObjects, true)
        this.outlinePass.edgeStrength = outlineParams.edgeStrength
        this.outlinePass.edgeGlow = outlineParams.edgeGlow
        this.outlinePass.edgeThickness = outlineParams.edgeThickness
        this.outlinePass.pulsePeriod = outlineParams.pulsePeriod
        this.outlinePass.visibleEdgeColor.set(outlineParams.visibleEdgeColor)
        this.outlinePass.hiddenEdgeColor.set(outlineParams.hiddenEdgeColor)
        this.outlinePass.downSampleRatio = outlineParams.downSampleRatio
        this.sceneComposer.addPass(this.outlinePass)
        this.outlinePass.enabled = false

        // output
        this.outputPass = new Bol3D.OutputPass();
        this.sceneComposer.addPass(this.outputPass);

        // passes end

        this.hdrLoader = new Bol3D.RGBELoader()
        this.pmremGenerator = new Bol3D.PMREMGenerator(this.renderer)
        this.envMap = null
        this.pmremGenerator.compileEquirectangularShader()

        // elements group
        // elements group: 标签/弹窗/飞线/水等
        // 1.标签
        this.tagGroup = new Bol3D.Group()
        this.tagGroup.userData.type = 'TagGroup'
        this.scene.add(this.tagGroup)
        // 3.道路
        this.roadGroup = new Bol3D.Group()
        this.roadGroup.userData.type = 'RoadGroup'
        this.scene.add(this.roadGroup)
        // 4.飞线
        this.flyLineGroup = new Bol3D.Group()
        this.flyLineGroup.userData.type = 'FlyLineGroup'
        this.scene.add(this.flyLineGroup)
        // 5.水
        this.waterGroup = new Bol3D.Group()
        this.waterGroup.userData.type = 'WaterGroup'
        this.scene.add(this.waterGroup)
        // 6.粒子
        this.particlesGroup = new Bol3D.Group()
        this.particlesGroup.userData.type = 'ParticlesGroup'
        this.scene.add(this.particlesGroup)
        // 7.反射
        this.reflectorGroup = new Bol3D.Group()
        this.reflectorGroup.userData.type = 'ReflectorGroup'
        this.scene.add(this.reflectorGroup)
        // 8.地板
        this.floorGroup = new Bol3D.Group()
        this.floorGroup.userData.type = 'FloorGroup'
        this.scene.add(this.floorGroup)
        // 9.管道
        this.pipeGroup = new Bol3D.Group()
        this.pipeGroup.userData.type = 'PipeGroup'
        this.scene.add(this.pipeGroup)
        // 10.云
        this.cloudsGroup = new Bol3D.Group()
        this.cloudsGroup.userData.type = 'CloudsGroup'
        this.scene.add(this.cloudsGroup)
        // 11.精灵（点位图标）
        this.spritesGroup = new Bol3D.Group()
        this.spritesGroup.userData.type = 'SpritesGroup'
        this.scene.add(this.spritesGroup)
        // 12.路线（漫游，巡游）
        this.roamingGroup = new Bol3D.Group()
        this.roamingGroup.userData.type = 'RoamingGroup'
        this.scene.add(this.roamingGroup)


        // pick events
        this.pickHelper = new PickHelper(this.inputElement, this);

        // models test
        this.gltfLoader = new Bol3D.GLTFLoader()
        this.dracoLoader = new Bol3D.DRACOLoader()
        this.dracoLoader.setDecoderPath(`/assets/3d/js/gltfDraco/`)
        this.dracoLoader.preload()
        this.gltfLoader.setDRACOLoader(this.dracoLoader)
        this.fbxLoader = new Bol3D.FBXLoader()
        this.objLoader = new Bol3D.OBJLoader()

        // animation frame & window resize

        this.clock = new Bol3D.Clock()
        this.bloomLayer = new Bol3D.Layers()
        this.bloomLayer.set(1)
        this.materials = {}

        let lastFrameTime = 0;

        this.animation = () => {
            const delta = this.clock.getDelta()
            const now = Date.now();
            if (now - lastFrameTime >= 33) { // 33ms ≈ 30 FPS
                // 执行渲染逻辑
                lastFrameTime = now;

                this.controls.update()
                if (this.bloomPass.enabled) {
                    this.scene.fog = null
                    this.scene.background = null
                    this.renderer.setClearColor(sceneOpts.bgColor, sceneOpts.alpha ? 0 : 1)
                    this.scene.traverse((obj) => {
                        if (this.bloomLayer.test(obj.layers) === false) {
                            // 做特殊处理， 此阶段换黑色材质渲染， 不然深度会有问题，无法正确展示和bloom物体的遮挡关系
                            if (!this.materials[obj.uuid]) this.materials[obj.uuid] = obj.material
                            if (Array.isArray(obj.material)) {
                                // eg. sky cube: MeshBasicMaterial[]
                                obj.material = [darkMaterial, darkMaterial, darkMaterial, darkMaterial, darkMaterial, darkMaterial]
                            } else if (obj.material instanceof Bol3D.MeshBasicMaterial) {
                                obj.material = obj.material.transparent ? darkMaterialT : darkMaterial
                            } else if (obj.material instanceof Bol3D.MeshLambertMaterial) {
                                obj.material = obj.material.transparent ? darkLamberMaterialT : darkLamberMaterial
                            } else if (obj.material instanceof Bol3D.SpriteMaterial) {
                                obj.material = obj.material.transparent ? darkSpriteMateralT : darkSpriteMateral
                            } else if (obj.material instanceof Bol3D.MeshStandardMaterial) {
                                obj.material = obj.material.transparent ? darkStandardMaterialT : darkStandardMaterial
                            } else if (obj.material instanceof Bol3D.MeshPhongMaterial) {
                                obj.material = obj.material.transparent ? darkPhongMaterialT : darkPhongMaterial
                            } else if (obj.material instanceof Bol3D.LineBasicMaterial) {
                                obj.material = obj.material.transparent ? darkLineMaterialT : darkLineMaterial
                            } else if (obj.material instanceof Bol3D.ShaderMaterial) {
                                obj.material = obj.material.transparent ? darkShaderMaterialT : darkShaderMaterial
                            } else if (obj.material instanceof Bol3D.PointsMaterial) {
                                obj.material = obj.material.transparent ? darkPointsMaterialT : darkPointsMaterial
                            }
                        }
                    })
                    this.bloomComposer.render()
                    this.scene.traverse((obj) => {
                        if (obj.userData.root === 'TransformControls') {
                            obj.visible = true
                        } else if (this.materials[obj.uuid]) {
                            obj.material = this.materials[obj.uuid]
                            delete this.materials[obj.uuid]
                        }
                    })
                    this.renderer.setClearColor(sceneOpts.bgColor, sceneOpts.alpha ? 0 : 1)
                }

                this.outlinePass.selectedObjects = this.outlineObjects


                this.sceneComposer.render()

                for (const key in this.sceneAnimations) {
                    this.sceneAnimations[key].forEach((item) => {
                        item.mixer.update(delta)
                    })
                }

                this.tweenGroup.update()
            }


        }

        this.renderer.setAnimationLoop(this.animation.bind(this))
    }

    // 根据路径加载模型
    loadModelsByUrl({ prefix = '', modelUrls, onProgress, onLoad }) {
        if (!modelUrls || !(modelUrls instanceof Array) || modelUrls.length == 0) {
            onLoad && onLoad(this)
            return
        }
        const len = modelUrls.length
        let count = 0
        modelUrls.forEach((urlInfo) => {
            const url = urlInfo.file
            const id = urlInfo.id
            if (id == undefined || url == undefined) console.error(`urls error:${url}'s id-${id} is undefined.`)
            const urlArr = url.split('/')
            const urlStr = urlArr[urlArr.length - 1]
            const start = urlStr.lastIndexOf('/')
            const end = urlStr.indexOf('.')
            const name = urlStr.substring(start + 1, end)
            const type = urlStr.substring(end + 1, urlStr.length)
            if (['glb', 'gltf'].includes(type.toLowerCase())) {
                this.gltfLoader.load(
                    prefix + url,
                    (gltf) => {
                        this.handleGLTF(gltf, name, id, url)
                        count++
                        onProgress && onProgress(gltf.scene, this)
                        if (count == len) onLoad && onLoad(this)
                    },
                    (event) => {
                        // console.log('event', event)
                    },
                    (error) => {
                        console.error(error)
                    }
                )
            } else if (['fbx'].includes(type.toLowerCase())) {
                this.fbxLoader.load(
                    prefix + url,
                    (group) => {
                        this.handleFBX(group, name, id, url)
                        count++
                        onProgress && onProgress(group, this)
                        if (count == len) onLoad && onLoad(this)
                    },
                    (event) => {
                        // console.log('event', event)
                    },
                    (error) => {
                        console.error(error)
                    }
                )
            } else if (['obj'].includes(type.toLowerCase())) {
                this.objLoader.load(
                    prefix + url,
                    (group) => {
                        this.handleOBJ(group, name, id, url)
                        count++
                        onProgress && onProgress(group, this)
                        if (count == len) onLoad && onLoad(this)
                    },
                    (event) => {
                        // console.log('event', event)
                    },
                    (error) => {
                        console.error(error)
                    }
                )
            } else {
                throw new Error(type + ' is not supported.')
            }
        })
    }

    // 解析gltf模型
    handleGLTF(gltf, name, index, url) {
        const enableShadow = this.renderer.shadowMap.enabled
        const scenes = gltf.scene
        const pId = `root_${name}_${index}`
        traverseGenerateUUID(scenes, pId)

        if (gltf.animations.length != 0) {
            this.sceneAnimations[name] = []

            for (var i = 0; i < gltf.animations.length; i++) {
                const mixer = new Bol3D.AnimationMixer(scenes)
                this.sceneAnimations[name].push({
                    mixer,
                    clip: gltf.animations[i],
                    uuid: `${name}_${gltf.animations[i].name}`
                })
                const m = mixer.clipAction(gltf.animations[i]).play()
                m.paused = true
            }
        }

        scenes.name = name
        scenes.userData.url = url ? url : ''
        scenes.userData.fileName = name
        scenes.userData.index = index

        let skeletonFlag = false

        scenes.traverse((child) => {
            if (child instanceof Bol3D.Mesh) {
                child.castShadow = enableShadow
                child.receiveShadow = enableShadow
                if (child.material instanceof Array) {
                    child.material = cloneMaterial(child.material)
                    child.material.forEach((mat) => {
                        if (mat instanceof Bol3D.MeshStandardMaterial || mat instanceof Bol3D.MeshPhysicalMaterial || mat instanceof Bol3D.MeshPhongMaterial || mat instanceof Bol3D.MeshLambertMaterial) mat.envMap = this.envMap
                    })
                } else {
                    if (child.material instanceof Bol3D.MeshStandardMaterial || child.material instanceof Bol3D.MeshPhysicalMaterial || child.material instanceof Bol3D.MeshPhongMaterial || child.material instanceof Bol3D.MeshLambertMaterial) {
                        child.material = cloneMaterial(child.material)
                        child.material.envMap = this.envMap
                    }
                }
                child.renderOrder = 1
            }

            if (child instanceof Bol3D.Bone || child instanceof Bol3D.SkinnedMesh) skeletonFlag = true
        })

        scenes.userData.type = skeletonFlag ? 'SkinnedMesh' : 'Mesh'

        this.scene.add(scenes)
        this.sceneModels.push(scenes.clone())
    }

    // 解析fbx模型
    handleFBX(fbxGroup, name, index, url) {
        const enableShadow = this.renderer.shadowMap.enabled
        const scenes = fbxGroup
        const pId = `root_${name}_${index}`
        traverseGenerateUUID(scenes, pId)

        scenes.name = name
        scenes.userData.url = url ? url : ''
        scenes.userData.fileName = name
        scenes.userData.index = index

        let skeletonFlag = false

        scenes.traverse((child) => {
            if (child instanceof Bol3D.Mesh) {
                child.castShadow = enableShadow
                child.receiveShadow = enableShadow
                if (child.material instanceof Array) {
                    // child.material = cloneMaterial(child.material)
                    child.material.forEach((mat) => {
                        if (mat instanceof Bol3D.MeshStandardMaterial || mat instanceof Bol3D.MeshPhysicalMaterial || mat instanceof Bol3D.MeshPhongMaterial || mat instanceof Bol3D.MeshLambertMaterial) mat.envMap = this.envMap
                    })
                } else {
                    if (child.material instanceof Bol3D.MeshStandardMaterial || child.material instanceof Bol3D.MeshPhysicalMaterial || child.material instanceof Bol3D.MeshPhongMaterial || child.material instanceof Bol3D.MeshLambertMaterial) {
                        child.material = cloneMaterial(child.material)
                        child.material.envMap = this.envMap
                    }
                }
                child.renderOrder = MODEL_RENDER_ORDER
            }

            if (child instanceof Bol3D.Bone || child instanceof Bol3D.SkinnedMesh) skeletonFlag = true
        })

        scenes.userData.type = skeletonFlag ? 'SkinnedMesh' : 'Mesh'

        this.scene.add(scenes)
        this.sceneModels.push(scenes.clone())
    }

    // 解析obj模型
    handleOBJ(objGroup, name, index, url) {
        const enableShadow = this.renderer.shadowMap.enabled
        const scenes = objGroup
        const pId = `root_${name}_${index}`
        traverseGenerateUUID(scenes, pId)

        scenes.name = name
        scenes.userData.url = url ? url : ''
        scenes.userData.fileName = name
        scenes.userData.index = index

        let skeletonFlag = false

        scenes.traverse((child) => {
            if (child instanceof Bol3D.Mesh) {
                child.castShadow = enableShadow
                child.receiveShadow = enableShadow
                if (child.material instanceof Array) {
                    child.material = cloneMaterial(child.material)
                    child.material.forEach((mat) => {
                        if (mat instanceof Bol3D.MeshStandardMaterial || mat instanceof Bol3D.MeshPhysicalMaterial || mat instanceof Bol3D.MeshPhongMaterial || mat instanceof Bol3D.MeshLambertMaterial) mat.envMap = this.envMap
                    })
                } else {
                    if (child.material instanceof Bol3D.MeshStandardMaterial || child.material instanceof Bol3D.MeshPhysicalMaterial || child.material instanceof Bol3D.MeshPhongMaterial || child.material instanceof Bol3D.MeshLambertMaterial) {
                        child.material = cloneMaterial(child.material)
                        child.material.envMap = this.envMap
                    }
                }
                child.renderOrder = 1
            }

            if (child instanceof Bol3D.Bone || child instanceof Bol3D.SkinnedMesh) skeletonFlag = true
        })

        scenes.userData.type = skeletonFlag ? 'SkinnedMesh' : 'Mesh'

        this.scene.add(scenes)
        this.sceneModels.push(scenes.clone())
    }

    // 解析clone模型
    handleClone(opts) {
        if (!opts) return
        const { model, animations, name, index, count } = opts

        const enableShadow = this.renderer.shadowMap.enabled
        const type = model.userData.type !== undefined ? model.userData.type : 'Mesh'
        let scenes
        if (type === 'Mesh') {
            scenes = model.clone()
        } else if (type === 'SkinnedMesh') {
            scenes = Bol3D.SkeletonUtils.clone(model)
        }
        if (!scenes) return
        const pId = `root_${name}_${index}_clone_${count}`
        traverseGenerateUUID(scenes, pId)

        if (animations && animations.length != 0) {
            this.sceneAnimations[`${name}_clone_${count}`] = []

            for (var i = 0; i < animations.length; i++) {
                const cloneMixer = new Bol3D.AnimationMixer(scenes)
                const cloneAnimation = this.sceneAnimations[name][i].clip.clone()
                this.sceneAnimations[`${name}_clone_${count}`].push({
                    mixer: cloneMixer,
                    clip: animations[i].clip,
                    uuid: `${name}_clone_${count}_${cloneAnimation.name}`
                })
                const m = cloneMixer.clipAction(cloneAnimation).play()
                m.paused = true
            }
        }

        scenes.name = `${name}_clone_${count}`
        scenes.userData.url = ''
        scenes.userData.fileName = name
        scenes.userData.index = index

        scenes.traverse((child) => {
            if (child instanceof Bol3D.Mesh) {
                child.castShadow = enableShadow
                child.receiveShadow = enableShadow
                if (child.material instanceof Array) {
                    child.material = cloneMaterial(child.material)
                    child.material.forEach((mat) => {
                        if (mat.isMeshStandardMaterial) {
                            mat.envMap = this.envMap
                        } else if (mat.isShaderMaterial) {
                            if (mat.uniforms.envMap) {
                                mat.envMap = this.envMap
                                mat.uniforms.envMap.value = this.envMap
                            }
                        }
                    })
                } else {
                    child.material = cloneMaterial(child.material)
                    child.material.envMap = this.envMap
                    if (child.material.uniforms && child.material.uniforms.envMap) {
                        child.material.uniforms.envMap.value = this.envMap
                    }
                }
                child.renderOrder = 1
            }
        })

        this.scene.add(scenes)

        return scenes
    }

    updateCameras(opts) {
        if (!opts) return
        // orbit camera
        if (opts.orbitCamera) {
            if (opts.orbitCamera.near !== undefined) this.camera.near = opts.orbitCamera.near
            if (opts.orbitCamera.far !== undefined) this.camera.far = opts.orbitCamera.far
            if (opts.orbitCamera.fov !== undefined) this.camera.fov = opts.orbitCamera.fov
            if (opts.orbitCamera.maxDistance !== undefined) this.controls.maxDistance = opts.orbitCamera.maxDistance
            if (opts.orbitCamera.minDistance !== undefined) this.controls.minDistance = opts.orbitCamera.minDistance
            if (opts.orbitCamera.maxPolarAngle !== undefined) this.controls.maxPolarAngle = degToRad(opts.orbitCamera.maxPolarAngle)
            if (opts.orbitCamera.minPolarAngle !== undefined) this.controls.minPolarAngle = degToRad(opts.orbitCamera.minPolarAngle)
            if (opts.orbitCamera.zoomSpeed !== undefined) this.controls.zoomSpeed = opts.orbitCamera.zoomSpeed
            if (opts.orbitCamera.rotateSpeed !== undefined) this.controls.rotateSpeed = opts.orbitCamera.rotateSpeed
            if (opts.orbitCamera.panSpeed !== undefined) this.controls.panSpeed = opts.orbitCamera.panSpeed
            if (opts.orbitCamera.keyPanSpeed !== undefined) this.controls.keyPanSpeed = opts.orbitCamera.keyPanSpeed
            if (opts.orbitCamera.enableDamping !== undefined) this.controls.enableDamping = opts.orbitCamera.enableDamping
            if (opts.orbitCamera.dampingFactor !== undefined) this.controls.dampingFactor = opts.orbitCamera.dampingFactor
            // if (opts.orbitCamera.position !== undefined) this.camera.position.set(opts.orbitCamera.position[0], opts.orbitCamera.position[1], opts.orbitCamera.position[2])
            // if (opts.orbitCamera.target !== undefined) this.controls.target.set(opts.orbitCamera.target[0], opts.orbitCamera.target[1], opts.orbitCamera.target[2])
            this.controls.object.updateProjectionMatrix()
            this.controls.update()
        }
    }

    updateBackground(publicPath, opts, cb) {
        if (!opts) return
        if (opts.type == 'panorama') {

            if (!(opts.panorama instanceof Array)) return

            const urls = opts.panorama

            const scale = opts.panoramaScale ? opts.panoramaScale : 1
            const rotation = opts.panoramaRotation ? opts.panoramaRotation : [0, 0, 0]
            const position = opts.panoramaPosition ? opts.panoramaPosition : [0, 0, 0]
            const SKY_RADIUS = 50000
            this.skyRadius = SKY_RADIUS

            loadSkyMaterial(urls, (skyGeometry, skyMaterial) => {
                if (this.sky) {
                    this.sky.geometry = skyGeometry
                    this.sky.material = skyMaterial
                } else {
                    this.sky = new Bol3D.Mesh(skyGeometry, skyMaterial)
                    this.scene.add(this.sky)
                }

                this.sky.scale.set(scale, -scale, scale)
                this.sky.rotation.set(degToRad(rotation[0]), degToRad(rotation[1]), degToRad(rotation[2]))
                this.sky.position.set(position[0], position[1], position[2])
                this.sky.userData.type = 'SkyBox'

                this.updateFlag--
                if (this.updateFlag === 0) cb && cb()
            })

        }
    }

    // 切换HDR
    setHDR(publicPath, urls, callback) {
        if (!(urls instanceof Array)) return

        if (urls.length == 1) {
            this.pmremGenerator.compileEquirectangularShader()
            this.hdrLoader.load(publicPath + urls[0], (texture) => {
                const envMap = this.pmremGenerator.fromEquirectangular(texture).texture
                this.pmremGenerator.dispose()
                this.envMap = envMap

                this.scene.children.forEach((child) => {
                    if (child.userData.fileName && child.userData.fileName !== '') {
                        child.traverse((gChild) => {
                            if (gChild.isMesh) {
                                if (gChild.material instanceof Array) {
                                    gChild.material.forEach((mat) => {
                                        if (mat instanceof Bol3D.MeshStandardMaterial || mat instanceof Bol3D.MeshPhysicalMaterial || mat instanceof Bol3D.MeshPhongMaterial || mat instanceof Bol3D.MeshLambertMaterial) {
                                            mat.envMap = envMap
                                        } else if (mat.isShaderMaterial) {
                                            if (mat.uniforms.envMap) {
                                                mat.envMap = envMap
                                                mat.uniforms.envMap.value = envMap
                                            }
                                        }
                                    })
                                } else if (gChild.material instanceof Bol3D.MeshStandardMaterial || gChild.material instanceof Bol3D.MeshPhysicalMaterial || gChild.material instanceof Bol3D.MeshPhongMaterial || gChild.material instanceof Bol3D.MeshLambertMaterial) {
                                    gChild.material.envMap = envMap
                                } else if (gChild.material.isShaderMaterial) {
                                    if (gChild.material.uniforms && gChild.material.uniforms.envMap) {
                                        gChild.material.envMap = envMap
                                        gChild.material.uniforms.envMap.value = envMap
                                    }
                                }
                            }
                        })
                    }
                })

                callback && callback(this.envMap)
            })
        } else if (urls.length == 6) {
            this.pmremGenerator.compileCubemapShader()
            const urls = []
            urls.forEach((hUrl) => {
                urls.push(publicPath + hUrl)
            })
            this.cubeTexLoader.load(urls, (texture) => {
                const envMap = this.pmremGenerator.fromCubemap(texture).texture
                this.pmremGenerator.dispose()
                this.envMap = envMap

                this.scene.children.forEach((child) => {
                    if (child.userData.fileName && child.userData.fileName !== '') {
                        child.traverse((gChild) => {
                            if (gChild.isMesh) {
                                if (gChild.material instanceof Array) {
                                    gChild.material.forEach((mat) => {
                                        if (mat instanceof Bol3D.MeshStandardMaterial || mat instanceof Bol3D.MeshPhysicalMaterial || mat instanceof Bol3D.MeshPhongMaterial || mat instanceof Bol3D.MeshLambertMaterial) {
                                            mat.envMap = envMap
                                        } else if (mat.isShaderMaterial) {
                                            if (mat.uniforms.envMap) {
                                                mat.envMap = envMap
                                                mat.uniforms.envMap.value = envMap
                                            }
                                        }
                                    })
                                } else if (gChild.material instanceof Bol3D.MeshStandardMaterial || gChild.material instanceof Bol3D.MeshPhysicalMaterial || gChild.material instanceof Bol3D.MeshPhongMaterial || gChild.material instanceof Bol3D.MeshLambertMaterial) {
                                    gChild.material.envMap = envMap
                                } else if (gChild.material.isShaderMaterial) {
                                    if (gChild.material.uniforms && gChild.material.uniforms.envMap) {
                                        gChild.material.envMap = envMap
                                        gChild.material.uniforms.envMap.value = envMap
                                    }
                                }
                            }
                        })
                    }
                })

                callback && callback(this.envMap)
            })
        } else if (urls.length === 0) {
            this.scene.children.forEach((child) => {
                if (child.userData.fileName && child.userData.fileName !== '') {
                    child.traverse((gChild) => {
                        if (gChild.isMesh) {
                            if (gChild.material instanceof Array) {
                                gChild.material.forEach((mat) => {
                                    if (mat instanceof Bol3D.MeshStandardMaterial || mat instanceof Bol3D.MeshPhysicalMaterial || mat instanceof Bol3D.MeshPhongMaterial || mat instanceof Bol3D.MeshLambertMaterial) {
                                        mat.envMap = null
                                    } else if (mat.isShaderMaterial) {
                                        if (mat.uniforms.envMap) {
                                            mat.envMap = null
                                            mat.uniforms.envMap.value = null
                                        }
                                    }
                                })
                            } else if (gChild.material instanceof Bol3D.MeshStandardMaterial || gChild.material instanceof Bol3D.MeshPhysicalMaterial || gChild.material instanceof Bol3D.MeshPhongMaterial || gChild.material instanceof Bol3D.MeshLambertMaterial) {
                                gChild.material.envMap = null
                            } else if (gChild.material.isShaderMaterial) {
                                if (gChild.material.uniforms && gChild.material.uniforms.envMap) {
                                    gChild.material.envMap = null
                                    gChild.material.uniforms.envMap.value = null
                                }
                            }
                        }
                    })
                }
            })
            this.envMap = null
            callback && callback()
        }
    }

    updateHDR(urls, cb) {
        if (urls === undefined) return
        this.setHDR('', urls, () => {
            this.updateFlag--
            if (this.updateFlag === 0) cb && cb()
        })
    }

    updateFog(opts) {
        if (this.fog) {
            this.fog.density = opts.density
            this.fog.color.set(opts.color)
        } else {
            this.fog = new Bol3D.FogExp2(opts.color, opts.density)
            this.scene.fog = this.fog
        }
    }

    updateScenes(opts, cb) {
        if (!opts) return
        const toneMappingExposure = opts && opts.toneMapping != undefined && opts.toneMapping.toneMappingExposure != undefined ? opts.toneMapping.toneMappingExposure : 1
        const toneMappingType = opts && opts.toneMapping != undefined && opts.toneMapping.toneMappingType != undefined ? opts.toneMapping.toneMappingType : LinearToneMapping
        this.renderer.toneMappingExposure = toneMappingExposure // 曝光系数
        this.renderer.toneMapping = toneMappingType
        this.updateFlag = 1
        if (opts.hdrUrls && opts.hdrUrls.length > 0) this.updateFlag++

        if (opts.background) this.updateBackground('', opts.background, cb)
        if (opts.hdrUrls) this.updateHDR(opts.hdrUrls, cb)
        if (opts.fog) this.updateFog(opts.fog)
    }

    updateLights(opts) {
        if (!opts) return
        // const enableShadow = this.attrs && this.attrs.enableShadow != undefined ? this.attrs.enableShadow : false
        if (opts.hemisphereLight) {
            let hemiLight = {
                skyColor: 0xffffff,
                groundColor: 0xaaaaaa,
                intensity: 0.1,
                position: [0, 500, 0],
                visible: false
            }
            hemiLight = Object.assign(hemiLight, opts.hemisphereLight)
            if (!this.hemiLight) {
                this.hemiLight = new Bol3D.HemisphereLight(hemiLight.skyColor, hemiLight.groundColor, hemiLight.intensity)
                this.hemiLight.uuid = opts.hemisphereLight.uuid
                this.hemiLight.position.set(hemiLight.position[0], hemiLight.position[1], hemiLight.position[2])
                this.scene.add(this.hemiLight)
            } else {
                this.hemiLight.uuid = opts.hemisphereLight.uuid
                this.hemiLight.color.set(hemiLight.skyColor)
                this.hemiLight.groundColor.set(hemiLight.groundColor)
                this.hemiLight.intensity = hemiLight.intensity
                this.hemiLight.position.set(hemiLight.position[0], hemiLight.position[1], hemiLight.position[2])
            }
            this.hemiLight.visible = hemiLight.visible
        }

        // rect area lights
        // if (opts.rectAreaLights) {
        //   opts.rectAreaLights.forEach((raLightOpts: RectAreaLightOpts) => {
        //     let rectAreaLightOpts = {
        //       color: 0xffffff,
        //       intensity: 0,
        //       width: 10,
        //       height: 10,
        //       position: [0, 0, 0],
        //       target: [0, 0, 0]
        //     }
        //     rectAreaLightOpts = Object.assign(rectAreaLightOpts, raLightOpts)
        //     const rectAreaLight = new RectAreaLight(rectAreaLightOpts.color, rectAreaLightOpts.intensity, rectAreaLightOpts.width, rectAreaLightOpts.height)
        //     rectAreaLight.position.set(rectAreaLightOpts.position[0], rectAreaLightOpts.position[1], rectAreaLightOpts.position[2])
        //     rectAreaLight.lookAt(0, 0, 0)
        //     rectAreaLight.userData.target = rectAreaLightOpts.target
        //     this.scene.add(rectAreaLight)
        //     this.rectAreaLights.push(rectAreaLight)
        //   })
        // }

        // point lights
        if (opts.pointLights) {
            this.pointLights.forEach((pLight) => {
                pLight.visible = false
            })

            opts.pointLights.forEach((ptOpts) => {
                let pointLightOpts = {
                    color: 0xffffff,
                    intensity: 0,
                    distance: 0,
                    decay: 1,
                    position: [0, 0, 0],
                    near: 1,
                    far: 10000,
                    bias: 0,
                    size: 2048,
                    castShadow: false,
                    visible: true
                }
                pointLightOpts = Object.assign(pointLightOpts, ptOpts)

                let flag = false // 灯光是否已经存在，否创建，存在则更新
                let pointLight = null
                this.pointLights.forEach((pLight) => {
                    if (pLight.uuid === ptOpts.uuid) {
                        flag = true
                        pointLight = pLight
                    }
                })

                if (!flag) {
                    pointLight = new Bol3D.PointLight()
                    this.scene.add(pointLight)
                    this.pointLights.push(pointLight)
                }
                pointLight.visible = pointLightOpts.visible
                pointLight.intensity = pointLightOpts.intensity
                pointLight.color.set(pointLightOpts.color)
                pointLight.distance = pointLightOpts.distance
                pointLight.decay = pointLightOpts.decay
                pointLight.uuid = ptOpts.uuid
                pointLight.position.set(pointLightOpts.position[0], pointLightOpts.position[1], pointLightOpts.position[2])
                // shadow
                pointLight.castShadow = pointLightOpts.castShadow
                pointLight.shadow.bias = pointLightOpts.bias
                pointLight.shadow.camera.near = pointLightOpts.near
                pointLight.shadow.camera.far = pointLightOpts.far
                pointLight.shadow.mapSize.width = pointLightOpts.size
                pointLight.shadow.mapSize.height = pointLightOpts.size
                pointLight.shadow.camera.updateProjectionMatrix()
                pointLight.shadow.needsUpdate = true
            })
        }

        // directionLights
        if (opts.directionLights) {
            this.directionLights.forEach((dLight) => {
                dLight.visible = false
            })

            opts.directionLights.forEach((dirLightOpts) => {
                let directionLightOpts = {
                    color: 0xffdcb2,
                    intensity: 2,
                    position: [1, 0, 0],
                    mapSize: [2048, 2048],
                    near: 0.01,
                    far: 10000,
                    bias: -0.0004,
                    distance: 900,
                    target: [0, 0, 0],
                    castShadow: false,
                    visible: true
                }
                directionLightOpts = Object.assign(directionLightOpts, dirLightOpts)

                let flag = false // 灯光是否已经存在，否创建，存在则更新
                let dirLight = null
                this.directionLights.forEach((dLight) => {
                    if (dLight.uuid === dirLightOpts.uuid) {
                        flag = true
                        dirLight = dLight
                    }
                })

                if (!flag) {
                    dirLight = new Bol3D.DirectionalLight()
                    dirLight.userData.type = dirLightOpts.type === 'SunLight' ? 'SunLight' : 'DirLight'
                    this.scene.add(dirLight.target)
                    this.scene.add(dirLight)
                    this.directionLights.push(dirLight)
                }
                dirLight.visible = directionLightOpts.visible
                dirLight.intensity = directionLightOpts.intensity
                dirLight.color.set(directionLightOpts.color)
                dirLight.uuid = dirLightOpts.uuid
                dirLight.position.set(directionLightOpts.position[0], directionLightOpts.position[1], directionLightOpts.position[2])
                dirLight.target.position.set(directionLightOpts.target[0], directionLightOpts.target[1], directionLightOpts.target[2])
                dirLight.castShadow = directionLightOpts.castShadow
                dirLight.shadow.mapSize.width = directionLightOpts.mapSize[0]
                dirLight.shadow.mapSize.height = directionLightOpts.mapSize[1]
                dirLight.shadow.bias = directionLightOpts.bias
                dirLight.shadow.camera.near = directionLightOpts.near
                dirLight.shadow.camera.far = directionLightOpts.far
                dirLight.shadow.camera.left = -directionLightOpts.distance
                dirLight.shadow.camera.right = directionLightOpts.distance
                dirLight.shadow.camera.top = directionLightOpts.distance
                dirLight.shadow.camera.bottom = -directionLightOpts.distance
                dirLight.shadow.camera.updateProjectionMatrix()
                dirLight.shadow.needsUpdate = true
            })
        }

        // spot lights
        if (opts.spotLights) {
            this.spotLights.forEach((spLight) => {
                spLight.visible = false
            })

            opts.spotLights.forEach((spotLightOpts) => {
                let sptLightOpts = {
                    color: 0xffdcb2,
                    intensity: 2,
                    position: [-1000, 1000, -1000],
                    target: [0, 0, 0],
                    mapSize: [2048, 2048],
                    decay: 2,
                    near: 1,
                    far: 10000,
                    angle: (45 * Math.PI) / 180,
                    distance: 0,
                    penumbra: 0.398,
                    bias: -0.0004,
                    focus: 1,
                    castShadow: false,
                    visible: true
                }
                sptLightOpts = Object.assign(sptLightOpts, spotLightOpts)

                let flag = false // 灯光是否已经存在，否创建，存在则更新
                let spotLight = null
                this.spotLights.forEach((spLight) => {
                    if (spLight.uuid === spotLightOpts.uuid) {
                        flag = true
                        spotLight = spLight
                    }
                })

                if (!flag) {
                    spotLight = new Bol3D.SpotLight()
                    this.scene.add(spotLight.target)
                    this.scene.add(spotLight)
                    this.spotLights.push(spotLight)
                }
                spotLight.visible = sptLightOpts.visible
                spotLight.intensity = sptLightOpts.intensity
                spotLight.color.set(sptLightOpts.color)
                spotLight.uuid = spotLightOpts.uuid
                spotLight.position.set(sptLightOpts.position[0], sptLightOpts.position[1], sptLightOpts.position[2])
                spotLight.target.position.set(sptLightOpts.target[0], sptLightOpts.target[1], sptLightOpts.target[2])
                spotLight.decay = sptLightOpts.decay
                spotLight.distance = sptLightOpts.distance
                spotLight.penumbra = sptLightOpts.penumbra
                // shadow
                spotLight.castShadow = sptLightOpts.castShadow
                spotLight.shadow.mapSize.width = sptLightOpts.mapSize[0]
                spotLight.shadow.mapSize.height = sptLightOpts.mapSize[1]
                spotLight.shadow.camera.near = sptLightOpts.near
                spotLight.shadow.camera.far = sptLightOpts.far
                spotLight.angle = degToRad(sptLightOpts.angle)
                spotLight.shadow.focus = sptLightOpts.focus
                spotLight.shadow.bias = sptLightOpts.bias
                spotLight.shadow.camera.updateProjectionMatrix()
                spotLight.shadow.needsUpdate = true
            })
        }

        if (opts.ambientLight) {
            let ambientLight = {
                intensity: 1.0,
                color: 0xffffff,
                visible: false
            }
            ambientLight = Object.assign(ambientLight, opts.ambientLight)
            if (!this.ambientLight) {
                this.ambientLight = new Bol3D.AmbientLight(ambientLight.color, ambientLight.intensity)
                this.ambientLight.uuid = opts.ambientLight.uuid
                this.scene.add(this.ambientLight)
            } else {
                this.ambientLight.color.set(ambientLight.color)
                this.ambientLight.uuid = opts.ambientLight.uuid
                this.ambientLight.intensity = ambientLight.intensity
            }
            this.ambientLight.visible = ambientLight.visible
        }
    }

    updateBloomPass(opts) {
        if (!opts) return

        this.bloomPass.enabled = opts.enabled
        this.finalbloomPass.enabled = opts.enabled
        this.finalbloomPass.material.uniforms.bloomTexture.value = opts.enabled ? this.bloomComposer.renderTarget2.texture : null

        if (opts.bloomStrength !== undefined) this.bloomPass.strength = opts.bloomStrength
        if (opts.bloomRadius !== undefined) this.bloomPass.radius = opts.bloomRadius
        if (opts.threshold !== undefined) this.bloomPass.threshold = opts.threshold
    }

    updateOutlinePass(opts) {
        if (!opts) return

        this.outlinePass.enabled = opts.enabled

        if (opts.edgeStrength !== undefined) this.outlinePass.edgeStrength = opts.edgeStrength
        if (opts.edgeGlow !== undefined) this.outlinePass.edgeGlow = opts.edgeGlow
        if (opts.edgeThickness !== undefined) this.outlinePass.edgeThickness = opts.edgeThickness
        if (opts.pulsePeriod !== undefined) this.outlinePass.pulsePeriod = opts.pulsePeriod
        if (opts.visibleEdgeColor !== undefined) this.outlinePass.visibleEdgeColor.set(opts.visibleEdgeColor)
        if (opts.hiddenEdgeColor !== undefined) this.outlinePass.hiddenEdgeColor.set(opts.hiddenEdgeColor)
    }

    updateDOFPass(opts) {
        if (!opts) return

        this.bokehPass.enabled = opts.enabled

        if (opts.aperture !== undefined) (this.bokehPass.uniforms).aperture.value = opts.aperture
        if (opts.maxblur !== undefined) (this.bokehPass.uniforms).maxblur.value = opts.maxblur
        if (opts.focus !== undefined) (this.bokehPass.uniforms).focus.value = opts.focus
    }


    updatePasses(opts) {
        if (!opts) return
        if (opts.shadow) this.renderer.shadowMap.enabled = opts.shadow.enabled
        if (opts.bloom) this.updateBloomPass(opts.bloom)
        if (opts.outline) this.updateOutlinePass(opts.outline)
        if (opts.dof) this.updateDOFPass(opts.dof)
    }

    updateBatchModels(modelListNodes) {
        modelListNodes.forEach((mlNode) => {
            const modelName = mlNode.name.split('.')[0]
            const matOptions = mlNode.options

            this.scene.children.forEach(model => {
                if (model.userData.fileName === modelName) {

                    model.traverse(child => {
                        if (child instanceof Bol3D.Mesh) {
                            if (child.material instanceof Array) {
                                child.material.forEach(mat => {
                                    if (mat.color && matOptions.color.needsUpdate) mat.color.set(matOptions.color.value)
                                    if (mat.emissive && matOptions.emissive.needsUpdate) mat.emissive.set(matOptions.emissive.value)
                                    if (mat.roughness && matOptions.roughness.needsUpdate) mat.roughness = matOptions.roughness.value
                                    if (mat.metalness && matOptions.metalness.needsUpdate) mat.metalness = matOptions.metalness.value
                                    if (mat.aoMapIntensity && matOptions.aoMapIntensity.needsUpdate) mat.aoMapIntensity = matOptions.aoMapIntensity.value
                                    if (mat.emissiveIntensity && matOptions.emissiveIntensity.needsUpdate) mat.emissiveIntensity = matOptions.emissiveIntensity.value
                                    if (mat.envMapIntensity && matOptions.envMapIntensity.needsUpdate) mat.envMapIntensity = matOptions.envMapIntensity.value
                                    if (mat.lightMapIntensity && matOptions.lightMapIntensity.needsUpdate) mat.lightMapIntensity = matOptions.lightMapIntensity.value
                                    if (mat.envMapRotation && matOptions.envMapRotation.needsUpdate) mat.envMapRotation.set(degToRad(matOptions.envMapRotation.value[0]), degToRad(matOptions.envMapRotation.value[1]), degToRad(matOptions.envMapRotation.value[2]))
                                    if (mat[matOptions.lightMapOrientation.value] && matOptions.lightMapOrientation.needsUpdate) {
                                        mat.lightMap = mat[matOptions.lightMapOrientation.value]
                                    }
                                    mat.needsUpdate = true
                                })
                            } else {
                                if (child.material.color && matOptions.color.needsUpdate) child.material.color.set(matOptions.color.value)
                                if (child.material.emissive && matOptions.emissive.needsUpdate) child.material.emissive.set(matOptions.emissive.value)
                                if (child.material.roughness && matOptions.roughness.needsUpdate) child.material.roughness = matOptions.roughness.value
                                if (child.material.metalness && matOptions.metalness.needsUpdate) child.material.metalness = matOptions.metalness.value
                                if (child.material.aoMapIntensity && matOptions.aoMapIntensity.needsUpdate) child.material.aoMapIntensity = matOptions.aoMapIntensity.value
                                if (child.material.emissiveIntensity && matOptions.emissiveIntensity.needsUpdate) child.material.emissiveIntensity = matOptions.emissiveIntensity.value
                                if (child.material.envMapIntensity && matOptions.envMapIntensity.needsUpdate) child.material.envMapIntensity = matOptions.envMapIntensity.value
                                if (child.material.lightMapIntensity && matOptions.lightMapIntensity.needsUpdate) child.material.lightMapIntensity = matOptions.lightMapIntensity.value
                                if (child.material.envMapRotation && matOptions.envMapRotation.needsUpdate) child.material.envMapRotation.set(degToRad(matOptions.envMapRotation.value[0]), degToRad(matOptions.envMapRotation.value[1]), degToRad(matOptions.envMapRotation.value[2]))
                                if (child.material[matOptions.lightMapOrientation.value] && matOptions.lightMapOrientation.needsUpdate) {
                                    child.material.lightMap = child.material[matOptions.lightMapOrientation.value]
                                }
                                child.material.needsUpdate = true
                            }
                        }
                    })
                }
            })
        })
    }

    updateElements(elements) {
        // console.log('elements', elements)

        if (!elements) return

        if (elements.tag) {
            this.tagGroup.children.forEach((tag) => {
                tag.visible = false
            })

            elements.tag.forEach((tagOpts) => {
                let tag = null
                let flag = false
                this.tagGroup.children.forEach((tagChild) => {
                    if (tagChild.uuid === tagOpts.uuid) {
                        tag = tagChild
                        flag = true
                    }
                })

                if (tagOpts.tagType === 'title') {
                    if (!flag) {
                        tag = new Bol3D.CompositeIconTitle(tagOpts)
                        this.tagGroup.add(tag)
                    }
                } else if (tagOpts.tagType === 'mark') {
                    if (!flag) {
                        tag = new Bol3D.CompositeIconTag(tagOpts)
                        this.tagGroup.add(tag)
                    }
                }
                // update by opts
                tag.renderOrder = tagOpts.renderOrder
                tag.uuid = tagOpts.uuid
                tag.name = tagOpts.name
                tag.visible = tagOpts.visible
                tag.position.set(tagOpts.position[0], tagOpts.position[1], tagOpts.position[2])
                tag.scale.set(tagOpts.size, tagOpts.size, tagOpts.size)
                tag.setFontColor(tagOpts.fontColor)
                tag.setBgColor(tagOpts.bgColor)
                tag.setStrokeColor(tagOpts.strokeColor)
                tag.setColor(tagOpts.color)
                tag.setSize(tagOpts.titleSize)
                tag.setOpacity(tagOpts.opacity)
                tag.setTitle(tagOpts.title)
                tag.setFontSize(tagOpts.fontSize)
            })
        }

        if (elements.road) {
            this.roadGroup.children.forEach((road) => {
                road.visible = false
            })

            elements.road.forEach((roadOpts) => {
                let road = null
                let flag = false
                this.roadGroup.children.forEach((roadChild) => {
                    if (roadChild.uuid === roadOpts.uuid) {
                        road = roadChild
                        flag = true
                    }
                })
                if (!flag) {
                    road = new Bol3D.Primitives.BaseLine(roadOpts)
                    this.roadGroup.add(road)
                }
                // update by opts
                road.renderOrder = roadOpts.renderOrder
                road.uuid = roadOpts.uuid
                road.visible = roadOpts.visible
                road.material.uniforms.diffuse.value.set(roadOpts.color)
                road.material.uniforms.attenuation.value = roadOpts.attenuation
                road.material.uniforms.lineWidth.value = roadOpts.lineWidth
                road.animation = roadOpts.animation
                road.animationSpeed = roadOpts.animationSpeed
                roadOpts.bloom === true ? this.addBloom(road) : this.removeBloom(road)
            })
        }

        if (elements.flyline) {
            this.flyLineGroup.children.forEach((flyLine) => {
                flyLine.visible = false
            })

            elements.flyline.forEach((flyLineOpts) => {
                if (flyLineOpts.startPoint) flyLineOpts.startPoint.data = new Bol3D.Vector3(flyLineOpts.startPoint.data.x, flyLineOpts.startPoint.data.y, flyLineOpts.startPoint.data.z)
                if (flyLineOpts.endPoint) flyLineOpts.endPoint.data = new Bol3D.Vector3(flyLineOpts.endPoint.data.x, flyLineOpts.endPoint.data.y, flyLineOpts.endPoint.data.z)

                let flyLine = null
                let flag = false
                this.flyLineGroup.children.forEach((flyLineChild) => {
                    if (flyLineChild.uuid === flyLineOpts.uuid) {
                        flyLine = flyLineChild
                        flag = true
                    }
                })
                if (!flag) {
                    flyLine = new Bol3D.Primitives.BaseFlyLine(flyLineOpts)
                    this.flyLineGroup.add(flyLine)
                }
                // update by opts
                flyLine.renderOrder = flyLineOpts.renderOrder
                flyLine.uuid = flyLineOpts.uuid
                flyLine.visible = flyLineOpts.visible
                flyLine.material.uniforms.diffuse.value.set(flyLineOpts.color)
                flyLine.material.uniforms.attenuation.value = flyLineOpts.attenuation
                flyLine.material.uniforms.lineWidth.value = flyLineOpts.lineWidth
                flyLine.animation = flyLineOpts.animation
                flyLine.animationSpeed = flyLineOpts.animationSpeed
                flyLineOpts.bloom === true ? this.addBloom(flyLine) : this.removeBloom(flyLine)
                // title
                if (flyLine.title) {
                    flyLine.titleVisible = flyLineOpts.titleVisible
                    flyLine.title.visible = flyLineOpts.titleVisible
                    flyLine.title.position.y = flyLineOpts.height
                    flyLine.title.update({
                        fontColor: flyLineOpts.titleFontColor,
                        strokeColor: flyLineOpts.titleStrokeColor,
                        titleBgColor: flyLineOpts.TitleBgColor,
                        size: flyLineOpts.titleSize,
                        text: flyLineOpts.title
                    })
                }
            })
        }

        if (elements.water) {
            this.waterGroup.children.forEach((water) => {
                water.visible = false
            })

            elements.water.forEach((waterOpts) => {
                let water = null
                let flag = false
                this.waterGroup.children.forEach((waterChild) => {
                    if (waterChild.uuid === waterOpts.uuid) {
                        water = waterChild
                        flag = true
                    }
                })
                if (!flag) {
                    water = new Bol3D.Water(waterOpts)
                    this.waterGroup.add(water)
                }
                // update by opts
                water.position.set(waterOpts.position[0], waterOpts.position[1], waterOpts.position[2])
                if (waterOpts.type === 'planeWater') water.scale.set(waterOpts.size, waterOpts.size, waterOpts.size)
                water.renderOrder = waterOpts.renderOrder
                water.uuid = waterOpts.uuid
                water.visible = waterOpts.visible
                water.material.side = waterOpts.side
                water.material.fog = waterOpts.fog
                water.material.uniforms.sunDirection.value.set(waterOpts.sunDirection.x, waterOpts.sunDirection.y, waterOpts.sunDirection.z)
                water.material.uniforms.distortionScale.value = waterOpts.distortionScale
                water.material.uniforms.sunColor.value.set(waterOpts.sunColor)
                water.material.uniforms.sunColor.value.convertSRGBToLinear()
                water.material.uniforms.waterColor.value.set(waterOpts.waterColor)
                water.material.uniforms.waterColor.value.convertSRGBToLinear()
                water.animationSpeed = waterOpts.animationSpeed
            })
        }

        if (elements.particles) {
            this.particlesGroup.children.forEach((particles) => {
                particles.visible = false
            })

            elements.particles.forEach((particlesOpts) => {
                let particles = null
                let flag = false
                this.particlesGroup.children.forEach((particlesChild) => {
                    if (particlesChild.uuid === particlesOpts.uuid) {
                        particles = particlesChild
                        flag = true
                    }
                })
                if (!flag) {
                    particles = new Bol3D.Primitives.BaseParticles(particlesOpts)
                    this.particlesGroup.add(particles)
                }
                // update by opts
                particles.position.set(particlesOpts.position[0], particlesOpts.position[1], particlesOpts.position[2])
                particles.scale.set(particlesOpts.scale[0], particlesOpts.scale[1], particlesOpts.scale[2])
                particles.smokeDir.set(particlesOpts.direction[0], particlesOpts.direction[1], particlesOpts.direction[2])
                particles.renderOrder = particlesOpts.renderOrder
                particles.uuid = particlesOpts.uuid
                particles.visible = particlesOpts.visible
                const smokeMap = this.texLoader.load(particlesOpts.assetsPath + particlesOpts.map)
                particles.material.uniforms.map.value = smokeMap
                particles.material.uniforms.useMap.value = 1
                particles.update({
                    color: particlesOpts.color,
                    numbers: particlesOpts.numbers,
                    depth: particlesOpts.depth,
                    height: particlesOpts.height,
                    width: particlesOpts.width,
                    size: particlesOpts.size
                })
                particles.startSmokeSimulation()
            })
        }

        if (elements.reflector) {
            this.reflectorGroup.children.forEach((reflector) => {
                reflector.visible = false
            })

            elements.reflector.forEach((reflectorOpts) => {
                let reflector = null
                let flag = false
                this.reflectorGroup.children.forEach((reflectorChild) => {
                    if (reflectorChild.uuid === reflectorOpts.uuid) {
                        reflector = reflectorChild
                        flag = true
                    }
                })
                if (!flag) {
                    reflector = new Bol3D.Reflector(reflectorOpts)
                    this.reflectorGroup.add(reflector)
                }
                // update by opts
                reflector.position.set(reflectorOpts.position[0], reflectorOpts.position[1], reflectorOpts.position[2])
                reflector.rotation.set(degToRad(reflectorOpts.rotation[0]), degToRad(reflectorOpts.rotation[1]), degToRad(reflectorOpts.rotation[2]))
                if (reflector.type === 'planeReflector') reflector.scale.set(reflectorOpts.size, reflectorOpts.size, reflectorOpts.size)
                reflector.renderOrder = reflectorOpts.renderOrder
                reflector.uuid = reflectorOpts.uuid
                reflector.visible = reflectorOpts.visible
                reflector.material.uniforms.opacity.value = reflectorOpts.opacity
                reflector.material.uniforms.color.value.set(reflectorOpts.color)
            })
        }

        if (elements.floor) {
            this.floorGroup.children.forEach((floor) => {
                floor.visible = false
            })

            elements.floor.forEach((floorOpts) => {
                let floor = null
                let flag = false
                this.floorGroup.children.forEach((floorChild) => {
                    if (floorChild.uuid === floorOpts.uuid) {
                        floor = floorChild
                        flag = true
                    }
                })
                if (!flag) {
                    floor = new Bol3D.Floor(floorOpts)
                    this.floorGroup.add(floor)
                }
                // update by opts
                floor.position.set(floorOpts.position[0], floorOpts.position[1], floorOpts.position[2])
                floor.scale.set(floorOpts.scale[0], 1, floorOpts.scale[2])
                floor.reflect = floorOpts.reflect
                    ; (floor.reflector.material).uniforms['opacity'].value = floorOpts.reflectOpacity !== undefined ? floorOpts.reflectOpacity : 1
                    ; (floor.reflector.material).uniforms['color'].value.set(floorOpts.reflectColor !== undefined ? floorOpts.reflectColor : '#ffffff')
                floor.renderOrder = floorOpts.renderOrder
                floor.uuid = floorOpts.uuid
                floor.visible = floorOpts.visible
                floor.material.transparent = floorOpts.transparent
                floor.material.opacity = floorOpts.opacity
                floor.material.fog = floorOpts.fog
                floor.material.side = floorOpts.side
                floor.material.color.set(floorOpts.color)
                if (floor.material.map) {
                    const { minFilter, magFilter, wrapS, wrapT, colorSpace, repeat } = floorOpts.map.options
                    floor.material.map.minFilter = minFilter
                    floor.material.map.magFilter = magFilter
                    floor.material.map.wrapS = wrapS
                    floor.material.map.wrapT = wrapT
                    floor.material.map.colorSpace = colorSpace
                    floor.material.map.repeat.set(repeat[0], repeat[1])
                }
            })
        }

        if (elements.clouds) {
            this.cloudsGroup.children.forEach((cloud) => {
                cloud.visible = false
            })

            elements.clouds.forEach((cloudOpts) => {
                let cloud = null
                let flag = false
                this.cloudsGroup.children.forEach((cloudChild) => {
                    if (cloudChild.uuid === cloudOpts.uuid) {
                        cloud = cloudChild
                        flag = true
                    }
                })
                if (!flag) {
                    cloud = new Bol3D.Primitives.BaseCloud(cloudOpts)
                    this.cloudsGroup.add(cloud)
                }
                // update by opts
                cloud.position.set(cloudOpts.position[0], cloudOpts.position[1], cloudOpts.position[2])
                cloud.scale.set(cloudOpts.scale[0], cloudOpts.scale[1], cloudOpts.scale[2])
                cloud.renderOrder = cloudOpts.renderOrder
                cloud.uuid = cloudOpts.uuid
                cloud.visible = cloudOpts.visible
                cloud.material.uniforms.base.value.set(cloudOpts.color)
                cloud.material.uniforms.size.value = cloudOpts.size
            })
        }

        if (elements.sprites) {
            this.spritesGroup.children.forEach((spt) => {
                spt.visible = false
            })

            elements.sprites.forEach((spriteOpts) => {
                let sprite = null
                let flag = false
                this.spritesGroup.children.forEach((spriteChild) => {
                    if (spriteChild.uuid === spriteOpts.uuid) {
                        sprite = spriteChild
                        flag = true
                    }
                })
                if (!flag) {
                    const opts = Object.assign({
                        cb: () => {
                            sprite.position.set(spriteOpts.position[0], spriteOpts.position[1], spriteOpts.position[2])
                            sprite.center.set(spriteOpts.center[0], spriteOpts.center[1])
                            if (sprite.texture) sprite.scale.set(spriteOpts.scale[0] * (sprite.texture.image.width / sprite.texture.image.height), spriteOpts.scale[1], 1)
                            sprite.material.sizeAttenuation = spriteOpts.sizeAttenuation
                            sprite.material.needsUpdate = true
                            sprite.renderOrder = spriteOpts.renderOrder
                            sprite.uuid = spriteOpts.uuid
                            sprite.visible = spriteOpts.visible
                            sprite.name = spriteOpts.name
                        }
                    }, spriteOpts)
                    sprite = new Bol3D.POI.Icon(opts)
                    this.spritesGroup.add(sprite)
                } else {
                    // update by opts
                    sprite.position.set(spriteOpts.position[0], spriteOpts.position[1], spriteOpts.position[2])
                    sprite.center.set(spriteOpts.center[0], spriteOpts.center[1])
                    if (sprite.texture) sprite.scale.set(spriteOpts.scale[0] * (sprite.texture.image.width / sprite.texture.image.height), spriteOpts.scale[1], 1)
                    sprite.material.sizeAttenuation = spriteOpts.sizeAttenuation
                    sprite.material.needsUpdate = true
                    sprite.renderOrder = spriteOpts.renderOrder
                    sprite.uuid = spriteOpts.uuid
                    sprite.visible = spriteOpts.visible
                    sprite.name = spriteOpts.name
                }
            })
        }

        if (elements.roaming) {
            this.roamingGroup.children.forEach((rg) => {
                rg.visible = false
            })

            elements.roaming.forEach((roamingOpts) => {
                let roaming = null
                let flag = false
                this.roamingGroup.children.forEach((roamingChild) => {
                    if (roamingChild.uuid === roamingOpts.uuid) {
                        roaming = roamingChild
                        flag = true
                    }
                })
                if (!flag) {
                    roaming = new Bol3D.Paths.LinePath(roamingOpts)
                    this.roamingGroup.add(roaming)
                } else {
                    // update by opts
                    roaming.renderOrder = roamingOpts.renderOrder
                    roaming.uuid = roamingOpts.uuid
                    roaming.visible = roamingOpts.visible
                    roaming.name = roamingOpts.name
                }
            })
        }
    }

    updateModels(nodes) {
        // todo 待优化 性能较差

        this.sceneModels.forEach((sceneModel) => {
            this.scene.children.forEach((child) => {
                if (child.userData.fileName === sceneModel.userData.fileName) child.visible = false
            })
        })

        const keys = Object.keys(nodes)

        for (let i = 0; i < keys.length; i++) {
            const node = nodes[keys[i]]

            this.scene.children.forEach((child) => {
                if (child.uuid === node.uuid) {
                    const flatten1 = flattenNodes(node)
                    const flatten2 = flattenNodes(child)

                    // traverseUpdateModelByNode(node, child, this)

                    traverseUpdateModelByNode2(flatten1, flatten2, this)
                }
            })
        }
    }

    updateAnimations(modelAnimationNodes) {
        modelAnimationNodes.forEach((mdNode) => {
            if (this.sceneAnimations[mdNode.root]) {
                for (let i = 0; i < this.sceneAnimations[mdNode.root].length; i++) {
                    if (this.sceneAnimations[mdNode.root][i].uuid === mdNode.uuid) {
                        ; (this.sceneAnimations[mdNode.root][i].mixer)._actions[0].timeScale = mdNode.mixer.timeScale
                            ; (this.sceneAnimations[mdNode.root][i].mixer)._actions[0].time = mdNode.mixer.time / 1000
                            ; (this.sceneAnimations[mdNode.root][i].mixer)._actions[0].paused = mdNode.paused
                    }
                }
            }
        })
    }

    // 根据配置文件更新场景
    updateSceneByNodes(node, duration = 0, cb) {
        this.pageUUID = node.uuid

        this.updateCameras(node.data.cameras)

        const cameraPos = { x: parseFloat(node.data.cameras.orbitCamera.position[0]), y: parseFloat(node.data.cameras.orbitCamera.position[1]), z: parseFloat(node.data.cameras.orbitCamera.position[2]) }
        const cameraTarget = { x: parseFloat(node.data.cameras.orbitCamera.target[0]), y: parseFloat(node.data.cameras.orbitCamera.target[1]), z: parseFloat(node.data.cameras.orbitCamera.target[2]) }
        const cameraState = {
            position: cameraPos,
            target: cameraTarget
        }

        cameraAnimation({
            container: this,
            cameraState,
            duration,
            callback: () => {
                this.updateScenes(node.data, () => {
                    this.updateLights(node.data.lights)
                    this.updatePasses(node.data)
                    this.updateBatchModels(node.data.modelList)
                    this.updateModels(node.data.template)
                    // this.updateElements(node.data.elements)
                    this.updateAnimations(node.data.modelAnimations)
                    cb && cb()
                })
            }
        })

    }

    resizeRendererToDisplaySize() {
        const canvas = this.renderer.domElement;
        const width = this.inputElement.clientWidth;
        const height = this.inputElement.clientHeight;
        const needResize = canvas.width !== width || canvas.height !== height;
        if (needResize) {
            this.renderer.setSize(width, height, false);
            this.camera.aspect = this.inputElement.clientWidth / this.inputElement.clientHeight;
            this.camera.updateProjectionMatrix();
        }
        return needResize;
    }
}