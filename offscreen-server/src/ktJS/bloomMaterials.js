import * as Bol3D from './main.js'

export const darkMaterial = new Bol3D.MeshBasicMaterial({ transparent: false, opacity: 1, fog: false, color: new Bol3D.Color(0, 0, 0) })
export const darkMaterialT = new Bol3D.MeshBasicMaterial({ transparent: true, opacity: 0, fog: false, color: new Bol3D.Color(0, 0, 0) })
export const darkLamberMaterial = new Bol3D.MeshLambertMaterial({ transparent: false, opacity: 1, fog: false, color: new Bol3D.Color(0, 0, 0) })
export const darkLamberMaterialT = new Bol3D.MeshLambertMaterial({ transparent: true, opacity: 0, fog: false, color: new Bol3D.Color(0, 0, 0) })
export const darkSpriteMateral = new Bol3D.SpriteMaterial({ color: new Bol3D.Color(0, 0, 0), transparent: false, opacity: 1, fog: false })
export const darkSpriteMateralT = new Bol3D.SpriteMaterial({ color: new Bol3D.Color(0, 0, 0), transparent: true, opacity: 0, fog: false })
export const darkStandardMaterial = new Bol3D.MeshStandardMaterial({
    transparent: false,
    color: new Bol3D.Color(0, 0, 0),
    fog: false,
    opacity: 1
})
export const darkStandardMaterialT = new Bol3D.MeshStandardMaterial({
    transparent: true,
    color: new Bol3D.Color(0, 0, 0),
    fog: false,
    opacity: 0
})
export const darkPhongMaterial = new Bol3D.MeshPhongMaterial({
    transparent: false,
    color: new Bol3D.Color(0, 0, 0),
    fog: false,
    opacity: 1
})
export const darkPhongMaterialT = new Bol3D.MeshPhongMaterial({
    transparent: true,
    color: new Bol3D.Color(0, 0, 0),
    fog: false,
    opacity: 0
})
export const darkPointsMaterial = new Bol3D.PointsMaterial({
    transparent: false,
    color: new Bol3D.Color(0, 0, 0),
    fog: false,
    opacity: 1,
})
export const darkPointsMaterialT = new Bol3D.PointsMaterial({
    transparent: true,
    color: new Bol3D.Color(0, 0, 0),
    fog: false,
    opacity: 0,
})

export const darkShaderMaterial = new Bol3D.ShaderMaterial({
    lights: false,
    transparent: false,
    fog: false,
    vertexShader: `
        #include <logdepthbuf_pars_vertex>
        #include <common>
        void main(){
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            #include <logdepthbuf_vertex>
        }
      `,
    fragmentShader: `
        #include <logdepthbuf_pars_fragment>
        #include <common>
        
        void main(){
          gl_FragColor = vec4(vec3(0.) , 1.0);
          
          #include <logdepthbuf_fragment>
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    uniforms: {
        diffuse: { value: new Bol3D.Color(0, 0, 0) },
        gradient: { value: new Bol3D.Color(0, 0, 0) },
        color: { value: new Bol3D.Color(0, 0, 0) },
        emissive: { value: new Bol3D.Color(0, 0, 0) },
        opacity: { value: 0 },
        map: { value: null },
        useMap: { value: false }
    }
})
export const darkShaderMaterialT = new Bol3D.ShaderMaterial({
    lights: false,
    transparent: true,
    fog: false,
    vertexShader: `
        #include <logdepthbuf_pars_vertex>
        #include <common>
        void main(){
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            #include <logdepthbuf_vertex>
        }
      `,
    fragmentShader: `
        #include <logdepthbuf_pars_fragment>
        #include <common>
        
        void main(){
          gl_FragColor = vec4(vec3(0.) , 0.0);
          
          #include <logdepthbuf_fragment>
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    uniforms: {
        diffuse: { value: new Bol3D.Color(0, 0, 0) },
        gradient: { value: new Bol3D.Color(0, 0, 0) },
        color: { value: new Bol3D.Color(0, 0, 0) },
        emissive: { value: new Bol3D.Color(0, 0, 0) },
        opacity: { value: 0 },
        map: { value: null },
        useMap: { value: false }
    }
})
export const darkLineMaterial = new Bol3D.LineBasicMaterial({
    color: '#000000',
    transparent: false,
    opacity: 1
})

export const darkLineMaterialT = new Bol3D.LineBasicMaterial({
    color: '#000000',
    transparent: true,
    opacity: 0
})